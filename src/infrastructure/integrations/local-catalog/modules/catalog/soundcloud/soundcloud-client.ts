import type { Cache } from '../../../platform/cache.js';
import type { Logger } from '../../../platform/shared/index.js';
import { DIRECT, type EgressCounters, type UpstreamFetch } from '../egress.js';

const API = 'https://api-v2.soundcloud.com';
const HOME = 'https://soundcloud.com';
const SCRIPT_URL = /src="((?:https:)?\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g;
const CLIENT_ID_PATTERN = /client_id\s*[:=]\s*"([a-zA-Z0-9]{32})"/;
const CLIENT_ID_KEY = 'soundcloud:client-id';
const CLIENT_ID_TTL_SECONDS = 7 * 24 * 3600;
const TIMEOUT_MS = 8_000;

/** A soundcloud answer that is not data: `status` 0 for a network error or no client id, 404 for a missing entity. */
export class SoundCloudError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'SoundCloudError';
  }
}

/**
 * The public soundcloud api (api-v2) from the api's own ip with the web player's client id. The
 * client id is read from the scripts of soundcloud.com and kept in memory and in redis
 * (`liner-web-cache:catalog:soundcloud:client-id`, 7 days); a 401/403 reads it again once.
 */
export class SoundCloudClient {
  private clientId: string | undefined;
  private discovering: Promise<string | undefined> | undefined;

  constructor(
    private readonly fetch: UpstreamFetch,
    private readonly cache: Cache,
    private readonly counters: EgressCounters,
    private readonly log: Logger,
  ) {}

  /**
   * GET on api-v2, the parsed json body.
   * @throws SoundCloudError with the status of a failed answer, 0 when soundcloud is unreachable
   */
  async json(path: string, params: Record<string, string> = {}): Promise<unknown> {
    let clientId = await this.currentClientId();
    let response = await this.get(path, params, clientId);
    if (response.status === 401 || response.status === 403) {
      const fresh = await this.rediscover(clientId);
      if (fresh) {
        clientId = fresh;
        response = await this.get(path, params, clientId);
      }
    }
    if (!response.ok) {
      // only frees the socket; the status is the answer
      await response.body?.cancel().catch(() => undefined);
      if (response.status !== 404) this.counters.count('soundcloud', DIRECT, 'err');
      throw new SoundCloudError(`SoundCloud ${path} failed with HTTP ${response.status}.`, response.status);
    }
    try {
      return (await response.json()) as unknown;
    } catch {
      this.counters.count('soundcloud', DIRECT, 'err');
      throw new SoundCloudError(`SoundCloud ${path} returned invalid JSON.`, 502);
    }
  }

  private async get(path: string, params: Record<string, string>, clientId: string): Promise<Response> {
    const url = new URL(path, API);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set('client_id', clientId);
    this.counters.count('soundcloud', DIRECT, 'req');
    try {
      return await this.fetch(url.toString(), { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      this.counters.count('soundcloud', DIRECT, 'err');
      throw new SoundCloudError(`SoundCloud is unreachable: ${err instanceof Error ? err.message : String(err)}`, 0);
    }
  }

  private async currentClientId(): Promise<string> {
    if (this.clientId) return this.clientId;
    // redis down: discover it from soundcloud.com instead
    const stored = await this.cache.get<string>(CLIENT_ID_KEY).catch(() => undefined);
    if (stored) {
      this.clientId = stored;
      return stored;
    }
    const discovered = await this.discover();
    if (!discovered) throw new SoundCloudError('SoundCloud has no client id right now.', 0);
    return discovered;
  }

  private async rediscover(rejected: string): Promise<string | undefined> {
    if (this.clientId === rejected) this.clientId = undefined;
    const discovered = await this.discover();
    return discovered && discovered !== rejected ? discovered : undefined;
  }

  private discover(): Promise<string | undefined> {
    this.discovering ??= this.readClientId().finally(() => {
      this.discovering = undefined;
    });
    return this.discovering;
  }

  private async readClientId(): Promise<string | undefined> {
    try {
      const html = await this.text(HOME);
      const scripts = [...html.matchAll(SCRIPT_URL)].map((match) =>
        match[1]!.startsWith('//') ? `https:${match[1]}` : match[1]!,
      );
      // the client id sits in one of the last bundles
      for (let index = scripts.length - 1; index >= 0; index -= 1) {
        const script = scripts[index]!;
        const found = (await this.text(script)).match(CLIENT_ID_PATTERN)?.[1];
        if (!found) continue;
        this.clientId = found;
        await this.cache
          .set(CLIENT_ID_KEY, found, CLIENT_ID_TTL_SECONDS)
          .catch((err: unknown) => this.log.warn({ tag: 'catalog', err }, 'soundcloud client id not stored'));
        return found;
      }
      this.log.warn({ tag: 'catalog' }, 'no soundcloud client id in the web player scripts');
    } catch (err) {
      this.log.warn({ tag: 'catalog', err }, 'soundcloud client id discovery failed');
    }
    return undefined;
  }

  private async text(url: string): Promise<string> {
    this.counters.count('soundcloud', DIRECT, 'req');
    const response = await this.fetch(url, {
      headers: { accept: 'text/html,application/javascript' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      this.counters.count('soundcloud', DIRECT, 'err');
      throw new Error(`${url} answered ${response.status}`);
    }
    return response.text();
  }
}
