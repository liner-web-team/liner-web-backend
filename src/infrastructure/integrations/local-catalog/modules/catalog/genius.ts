import type { Cache } from '../../platform/cache.js';
import type { SocksPool } from '../../platform/http/socks-pool.js';
import type { Logger } from '../../platform/shared/index.js';
import type { EgressCounters, UpstreamFetch } from './egress.js';
import { asArray, asRecord, numberValue, opt, trimmedString } from './json.js';
import { normalizeTrackString, toPhoneticLatin } from './matching/phonetic.js';

/** What genius adds to an artist page. */
export interface GeniusArtist {
  bio?: string;
  imageUrl?: string;
  aka?: string[];
  username?: string;
}

const API = 'https://genius.com/api';
const FOUND_TTL_SECONDS = 60 * 24 * 3600;
const FOUND_FRESH_SECONDS = 14 * 24 * 3600;
const MISSING_TTL_SECONDS = 7 * 24 * 3600;
const TIMEOUT_MS = 8_000;
const ATTEMPTS = 2;
const MAX_BIO_LENGTH = 5_000;
const MAX_AKA = 10;
const IMAGE_HOST = /(^|\.)genius\.com$/;

type Stored = { artist: GeniusArtist | null };

function sameName(left: string, right: string): boolean {
  const a = normalizeTrackString(left);
  const b = normalizeTrackString(right);
  return (
    (a.length > 0 && (a === b || a.replace(/\s+/g, '') === b.replace(/\s+/g, ''))) ||
    toPhoneticLatin(left) === toPhoneticLatin(right)
  );
}

function imageUrl(value: unknown): string | undefined {
  const url = trimmedString(value);
  if (!url || /default_avatar|default_cover/.test(url)) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && IMAGE_HOST.test(parsed.hostname) ? url : undefined;
  } catch {
    // not a url: genius gave no image
    return undefined;
  }
}

/** The genius artist id of the hit whose name is the artist's (normalized, or the same latin sound-alike). */
function matchArtist(search: unknown, name: string): number | undefined {
  for (const section of asArray(asRecord(asRecord(search)?.response)?.sections)) {
    for (const hit of asArray(asRecord(section)?.hits)) {
      const result = asRecord(asRecord(hit)?.result);
      const id = numberValue(result?.id);
      const hitName = trimmedString(result?.name);
      if (asRecord(hit)?.type === 'artist' && id !== undefined && hitName && sameName(hitName, name)) return id;
    }
  }
  return undefined;
}

/** The fields of a genius `/artists/:id` answer the artist page shows. */
export function mapGeniusArtist(body: unknown): GeniusArtist {
  const artist = asRecord(asRecord(asRecord(body)?.response)?.artist);
  const bio = trimmedString(asRecord(artist?.description)?.plain);
  const aka = asArray(artist?.alternate_names)
    .flatMap((name) => trimmedString(name) ?? [])
    .slice(0, MAX_AKA);
  return {
    ...opt('bio', bio && bio !== '?' ? bio.slice(0, MAX_BIO_LENGTH) : undefined),
    ...opt('imageUrl', imageUrl(artist?.image_url)),
    ...opt('aka', aka.length > 0 ? aka : undefined),
    ...opt('username', trimmedString(asRecord(artist?.user)?.login)),
  };
}

/**
 * Artist bios, pictures, aliases and accounts from genius (`genius.com/api`), found by name.
 * Genius refuses the servers' own ips, so every request goes through the warp pool; without a
 * usable proxy nothing is looked up and the artist page has no genius fields. Cached in `cache`
 * under `genius:<normalized name>`: a match for 60 days (fresh 14), no match for 7 days; a
 * failed lookup is not cached and a stale entry is served instead.
 */
export class Genius {
  private readonly inflight = new Map<string, Promise<GeniusArtist | undefined>>();

  constructor(
    private readonly fetch: UpstreamFetch,
    private readonly proxies: SocksPool | undefined,
    private readonly cache: Cache,
    private readonly counters: EgressCounters,
    private readonly log: Logger,
  ) {}

  /** The genius fields of the artist with this name, undefined when genius has none or cannot be asked. */
  artist(name: string): Promise<GeniusArtist | undefined> {
    const key = `genius:${normalizeTrackString(name)}`;
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.lookup(key, name).finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    return pending;
  }

  private async lookup(key: string, name: string): Promise<GeniusArtist | undefined> {
    // redis down: ask genius instead
    const cached = await this.cache.getEntry<Stored>(key).catch(() => undefined);
    if (cached && !cached.isStale) return cached.value.artist ?? undefined;
    if (!this.proxies || this.proxies.available() === 0) return cached?.value.artist ?? undefined;
    let artist: GeniusArtist | null;
    try {
      const id = matchArtist(await this.get(`/search/artist?q=${encodeURIComponent(name)}`), name);
      artist = id === undefined ? null : mapGeniusArtist(await this.get(`/artists/${id}?text_format=plain`));
    } catch (err) {
      this.log.warn({ tag: 'catalog', err, name }, 'genius lookup failed');
      return cached?.value.artist ?? undefined;
    }
    await this.cache
      .set(
        key,
        { artist } satisfies Stored,
        artist ? FOUND_TTL_SECONDS : MISSING_TTL_SECONDS,
        artist ? FOUND_FRESH_SECONDS : undefined,
      )
      .catch((err: unknown) => this.log.warn({ tag: 'catalog', err }, 'genius answer not cached'));
    return artist ?? undefined;
  }

  // through up to two proxies; a refused or failing proxy rests in the pool
  private async get(path: string): Promise<unknown> {
    let last: unknown = new Error('no proxy available');
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const node = this.proxies?.getProxy();
      if (!node) break;
      this.counters.count('genius', node.name, 'req');
      try {
        const res = await this.fetch(`${API}${path}`, {
          headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0' },
          dispatcher: node.dispatcher,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (res.ok) return (await res.json()) as unknown;
        // only frees the socket before the next proxy
        await res.body?.cancel().catch(() => undefined);
        this.counters.count('genius', node.name, res.status === 403 || res.status === 429 ? 'bot' : 'err');
        this.proxies?.reportFeedback(node.name, res.status);
        last = new Error(`genius ${path} answered ${res.status}`);
      } catch (err) {
        this.counters.count('genius', node.name, 'err');
        this.proxies?.reportFeedback(node.name, 0);
        last = err;
      }
    }
    throw last;
  }
}
