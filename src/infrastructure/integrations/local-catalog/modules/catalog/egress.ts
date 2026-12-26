import type { RedisClient as Redis } from "../../../../redis/redis-client.js";
import type { SocksPool } from '../../platform/http/socks-pool.js';
import { metrics } from '../../platform/metrics.js';
import type { Logger, TimedFetchInit } from '../../platform/shared/index.js';

/** `fetch` to a provider; `dispatcher` is set when the request goes through a socks proxy. */
export type UpstreamFetch = (url: string, init: TimedFetchInit) => Promise<Response>;

/** One way out to a provider: the api's own ip (`direct`) or one warp socks proxy (its url). */
export interface Egress {
  name: string;
  fetch(url: string, init?: TimedFetchInit): Promise<Response>;
}

/** The providers the catalog talks to, the first part of every egress counter. */
export type Provider = 'youtube' | 'soundcloud' | 'genius';

/** What happened to one upstream request: sent, failed, or answered with a bot check. */
export type Outcome = 'req' | 'err' | 'bot';

/** Name of the api's own ip among the egresses. */
export const DIRECT = 'direct';
const REST_MS = 10 * 60_000;
const COUNTER_TTL_SECONDS = 3 * 24 * 3600;
// at most this many youtube requests of one replica at a time, the rest wait
const MAX_CONCURRENT = 16;

/**
 * Counts upstream requests per provider and egress: in the minute metrics (`catalog.req`,
 * `catalog.err`, `catalog.bot`) and in the redis hash `liner-web-cache:catalog:egress:<YYYY-MM-DDTHH>`
 * (field `<provider>:<egress>:<outcome>`, kept 3 days) that shows which egress is refused.
 * Fire and forget: a redis error only skips the count.
 */
export class EgressCounters {
  constructor(
    private readonly redis: Redis,
    private readonly log: Logger,
  ) {}

  /** Adds one to the counter of this provider, egress and outcome. */
  count(provider: Provider, egress: string, outcome: Outcome): void {
    metrics.count(`catalog.${outcome}`);
    const key = `liner-web-cache:catalog:egress:${new Date().toISOString().slice(0, 13)}`;
    this.redis
      .multi()
      .hincrby(key, `${provider}:${egress}:${outcome}`, 1)
      .expire(key, COUNTER_TTL_SECONDS)
      .exec()
      .catch((err: unknown) => this.log.warn({ tag: 'catalog', err }, 'egress counter failed'));
  }
}

/**
 * The egresses to youtube music: the api's own ipv4 first, the warp socks proxies of `proxies`
 * when it rests or failed. An egress that failed or met a bot check rests 10 minutes on this
 * replica (in memory: every replica has its own ip). At most 16 requests of a replica are in
 * flight, the others queue.
 */
export class EgressPool {
  private readonly resting = new Map<string, number>();
  private readonly direct: Egress;
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly fetch: UpstreamFetch,
    private readonly proxies: SocksPool | undefined,
  ) {
    this.direct = { name: DIRECT, fetch: (url, init) => this.limited(() => fetch(url, init ?? {})) };
  }

  /** The first egress that is neither resting nor in `tried`: direct, then a random proxy. */
  pick(tried: ReadonlySet<string>): Egress | undefined {
    const now = Date.now();
    const usable = (name: string) => !tried.has(name) && (this.resting.get(name) ?? 0) <= now;
    if (usable(DIRECT)) return this.direct;
    const node = this.proxies?.getProxy(usable);
    if (!node) return undefined;
    return {
      name: node.name,
      fetch: (url, init) => this.limited(() => this.fetch(url, { ...init, dispatcher: node.dispatcher })),
    };
  }

  /** Takes an egress out for 10 minutes after an error or a bot check. */
  rest(name: string): void {
    this.resting.set(name, Date.now() + REST_MS);
  }

  private async limited<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT) await new Promise<void>((resolve) => this.waiting.push(resolve));
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}
