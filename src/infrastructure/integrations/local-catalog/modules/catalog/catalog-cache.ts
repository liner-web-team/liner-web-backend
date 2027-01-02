import { randomUUID } from 'node:crypto';
import type { RedisClient as Redis } from "../../../../redis/redis-client.js";
import type { Cache } from '../../platform/cache.js';
import type { Logger } from '../../platform/shared/index.js';

/** How long an entry kind is served fresh and how long it is kept (served stale) at all. */
export interface Policy {
  freshSeconds: number;
  ttlSeconds: number;
}

/** What a loader found: `null` is "the provider has no such entity". */
export interface Loaded<T> {
  value: T | null;
  /** answered while some request of it failed: fresh for 5 minutes only */
  degraded?: boolean;
}

const NEGATIVE_TTL_SECONDS = 3600;
const DEGRADED_FRESH_SECONDS = 5 * 60;
const LOCK_MS = 15_000;
const LOCK_WAIT_MS = 4_000;
const LOCK_POLL_MS = 150;
const RELEASE_LOCK = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0`;

/**
 * The catalog's read-through cache on {@link Cache} (scope `catalog:`, so `liner-web-cache:catalog:<key>`,
 * gzip from 1 KB): fresh entries are served, stale ones are served and refreshed in the
 * background, misses are loaded. "Not found" is kept for an hour (value null); a failed load is
 * never cached and keeps the stale entry. One load per key: in process through a shared
 * promise, across replicas through the lock `liner-web-cache:catalog:lock:<key>` (15 s) whose losers
 * wait up to 4 s for the winner to fill the entry. Redis errors only skip the cache.
 */
export class CatalogCache {
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly cache: Cache,
    private readonly redis: Redis,
    private readonly log: Logger,
  ) {}

  /** The entry under `key`, loaded on a miss; null when the provider has no such entity. */
  async serve<T>(key: string, policy: Policy, load: () => Promise<Loaded<T>>): Promise<T | null> {
    const hit = await this.read<T>(key);
    if (hit && !hit.isStale) return hit.value;
    if (hit && hit.value !== null) {
      this.refresh(key, policy, load).catch((err: unknown) =>
        this.log.warn({ tag: 'catalog', err, key }, 'background catalog refresh failed'),
      );
      return hit.value;
    }
    return this.refresh(key, policy, load);
  }

  /**
   * The entry under `key` as cached, stale or not, without loading or refreshing anything:
   * undefined on a miss, null for "not found".
   */
  async peek<T>(key: string): Promise<T | null | undefined> {
    const hit = await this.read<T>(key);
    return hit ? hit.value : undefined;
  }

  /** Stores an entry another answer already holds (the tracks of an album page). */
  async put(key: string, value: unknown, policy: Policy): Promise<void> {
    await this.cache.set(key, value, policy.ttlSeconds, policy.freshSeconds);
  }

  /** The entries under `keys` that are cached, stale ones included; null for "not found". */
  async many<T>(keys: string[]): Promise<Map<string, T | null>> {
    return this.cache.getMany<T | null>(keys).catch((err: unknown) => {
      this.log.warn({ tag: 'catalog', err }, 'catalog cache read failed');
      return new Map<string, T | null>();
    });
  }

  /** Remembers that the provider has no entity under `key`, for an hour. */
  async putMissing(key: string): Promise<void> {
    await this.cache.set(key, null, NEGATIVE_TTL_SECONDS);
  }

  private async read<T>(key: string) {
    try {
      return await this.cache.getEntry<T | null>(key);
    } catch (err) {
      this.log.warn({ tag: 'catalog', err, key }, 'catalog cache read failed');
      return undefined;
    }
  }

  private refresh<T>(key: string, policy: Policy, load: () => Promise<Loaded<T>>): Promise<T | null> {
    let pending = this.inflight.get(key) as Promise<T | null> | undefined;
    if (!pending) {
      pending = this.loadAndStore(key, policy, load).finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    return pending;
  }

  private async loadAndStore<T>(key: string, policy: Policy, load: () => Promise<Loaded<T>>): Promise<T | null> {
    const lockKey = `liner-web-cache:catalog:lock:${key}`;
    const token = randomUUID();
    // without redis every replica loads for itself
    const locked = (await this.redis.set(lockKey, token, 'PX', LOCK_MS, 'NX').catch(() => 'OK')) === 'OK';
    try {
      if (!locked) {
        const filled = await this.waitForFill<T>(key);
        if (filled !== undefined) return filled;
      } else {
        // a load that finished between our stale read and this lock already filled the entry
        const hit = await this.read<T>(key);
        if (hit && !hit.isStale) return hit.value;
      }
      const { value, degraded } = await load();
      const write =
        value === null
          ? this.putMissing(key)
          : this.cache.set(key, value, policy.ttlSeconds, degraded ? DEGRADED_FRESH_SECONDS : policy.freshSeconds);
      await write.catch((err: unknown) => this.log.warn({ tag: 'catalog', err, key }, 'catalog entry not cached'));
      return value;
    } finally {
      // the lock expires by itself when redis is gone
      if (locked) await this.redis.eval(RELEASE_LOCK, 1, lockKey, token).catch(() => undefined);
    }
  }

  // undefined: nothing fresh arrived in time, the caller loads it itself
  private async waitForFill<T>(key: string): Promise<T | null | undefined> {
    const until = Date.now() + LOCK_WAIT_MS;
    while (Date.now() < until) {
      await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
      const hit = await this.read<T>(key);
      if (hit && !hit.isStale) return hit.value;
    }
    return undefined;
  }
}
