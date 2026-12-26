import type { RedisClient as Redis } from "../../../../redis/redis-client.js";
import type { Cache } from '../../platform/cache.js';
import type { SocksPool } from '../../platform/http/socks-pool.js';
import { NotFoundError, ServiceUnavailableError, timedFetch, type Logger, type Track } from '../../platform/shared/index.js';
import { isTrackId } from '../../platform/tracks/track-id.js';
import { CatalogCache, type Loaded, type Policy } from './catalog-cache.js';
import type {
  AlbumDetails,
  ArtistDetails,
  PlaylistDetails,
  SearchItem,
  SearchQuery,
  SearchResponse,
  TrackDetails,
} from './catalog.schemas.js';
import { EgressCounters, EgressPool, type Egress, type UpstreamFetch } from './egress.js';
import { Genius, type GeniusArtist } from './genius.js';
import { opt } from './json.js';
import { mergeSoundCloudTracks } from './search-merge.js';
import { SoundCloudClient, SoundCloudError } from './soundcloud/soundcloud-client.js';
import {
  getSoundCloudAlbum,
  getSoundCloudArtist,
  getSoundCloudPlaylist,
  getSoundCloudTrack,
  getSoundCloudTracks,
  searchSoundCloud,
  type SoundCloudSearchHit,
} from './soundcloud/soundcloud-catalog.js';
import { parseSoundCloudTrackId } from './soundcloud/soundcloud-ids.js';
import { InnertubeError, type Upstream } from './youtube/innertube-client.js';
import { searchYoutube } from './youtube/search.js';
import { VisitorStore } from './youtube/visitor-data.js';
import { getAlbum, getArtist, getPlaylist, getTrack, getTracks } from './youtube/youtube-catalog.js';

const HOUR = 3600;
const DAY = 24 * HOUR;
const POLICIES = {
  search: { freshSeconds: 6 * HOUR, ttlSeconds: 3 * DAY },
  artist: { freshSeconds: 12 * HOUR, ttlSeconds: 14 * DAY },
  album: { freshSeconds: 7 * DAY, ttlSeconds: 60 * DAY },
  playlist: { freshSeconds: HOUR, ttlSeconds: 3 * DAY },
  track: { freshSeconds: 7 * DAY, ttlSeconds: 60 * DAY },
} satisfies Record<string, Policy>;
// egresses one youtube answer may try
const ATTEMPTS = 3;
const YOUTUBE_BATCH = 50;
// the search answers without soundcloud past this, the artist page without genius
const SOUNDCLOUD_SEARCH_MS = 2_500;
const GENIUS_WAIT_MS = 3_000;
const SOUNDCLOUD_ID = /^sc[:_]/;

/** What the catalog is built from; `fetch` and `proxies` are replaced in tests. */
export interface CatalogDependencies {
  redis: Redis;
  /** the cache scoped to `catalog:` */
  cache: Cache;
  log: Logger;
  /** every request to youtube, soundcloud and genius (default `timedFetch`) */
  fetch?: UpstreamFetch;
  /** the warp pool: youtube's fallback egress and genius' only one */
  proxies?: SocksPool;
}

interface Failure {
  status: number;
  reason: string;
  bot: boolean;
}

function unavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError('The catalog is not available right now.', 'CATALOG_UNAVAILABLE');
}

function withGenius(artist: ArtistDetails, genius: GeniusArtist | undefined): ArtistDetails {
  if (!genius) return artist;
  return {
    ...artist,
    ...opt('bio', artist.bio ?? genius.bio),
    ...opt('geniusImageUrl', genius.imageUrl),
    ...opt('geniusAka', genius.aka),
    ...opt('geniusUsername', genius.username),
  };
}

function trackOf(details: TrackDetails): Track {
  const { releaseDate, ...track } = details;
  void releaseDate;
  return track;
}

/**
 * The music catalog: youtube music (InnerTube) and soundcloud (api-v2) read by the api itself,
 * with genius for artist bios. Every answer is cached (modules/catalog/catalog-cache.ts, keys
 * `liner-web-cache:catalog:<kind>:<id>`) and every track of an answer is kept as `track:<id>` for
 * {@link CatalogService.tracks}. Youtube goes out direct first and through the warp pool when the
 * direct egress rests (modules/catalog/egress.ts); soundcloud direct; genius only through warp.
 * Soundcloud ids: `sc:<n>` tracks, `sc_user_<n>` artists, `sc_playlist_<n>` sets.
 */
export class CatalogService {
  private readonly cached: CatalogCache;
  private readonly egresses: EgressPool;
  private readonly visitors: VisitorStore;
  private readonly counters: EgressCounters;
  private readonly soundcloud: SoundCloudClient;
  private readonly genius: Genius;
  private readonly log: Logger;

  constructor({ redis, cache, log, fetch, proxies }: CatalogDependencies) {
    const upstreamFetch: UpstreamFetch =
      fetch ?? ((url, init) => timedFetch(url, init, { tag: 'catalog', logger: log }));
    this.log = log;
    this.cached = new CatalogCache(cache, redis, log);
    this.egresses = new EgressPool(upstreamFetch, proxies);
    this.visitors = new VisitorStore(redis);
    this.counters = new EgressCounters(redis, log);
    this.soundcloud = new SoundCloudClient(upstreamFetch, cache, this.counters, log);
    this.genius = new Genius(upstreamFetch, proxies, cache, this.counters, log);
  }

  /**
   * Search hits of youtube music, with soundcloud tracks youtube does not have merged in for
   * `all` and `track` (soundcloud gets 2.5 s; youtube failing with soundcloud answering gives the
   * soundcloud tracks alone). Cached 6 hours by kind and the lowercased query.
   * @throws 503 `CATALOG_UNAVAILABLE`
   */
  async search(query: SearchQuery): Promise<SearchResponse> {
    const q = query.q.trim().replace(/\s+/g, ' ');
    const type = query.type ?? 'all';
    const items = await this.cached.serve(`search:${type}:${q.toLowerCase()}`, POLICIES.search, async () => {
      const soundcloud = type === 'all' || type === 'track' ? this.soundcloudHits(q) : Promise.resolve([]);
      let loaded: Loaded<SearchItem[]>;
      try {
        loaded = await this.youtube((upstream) => searchYoutube(upstream, q, type));
      } catch (err) {
        if ((await soundcloud).length === 0) throw err;
        loaded = { value: [], degraded: true };
      }
      const value = mergeSoundCloudTracks(q, loaded.value ?? [], await soundcloud);
      this.keepTracks(value.flatMap((item) => (item.type === 'track' ? [item] : [])));
      return { value, ...opt("degraded", loaded.degraded) };
    });
    return { items: items ?? [] };
  }

  /**
   * An artist page with genius' picture, aliases, account and (when the source has none) bio;
   * genius gets 3 s, a slower lookup fills its cache for the next request.
   * @throws 404 `ARTIST_NOT_FOUND`, 503 `CATALOG_UNAVAILABLE`
   */
  async artist(id: string): Promise<ArtistDetails> {
    const artist = await this.cached.serve(`artist:${id}`, POLICIES.artist, async () => {
      const loaded = SOUNDCLOUD_ID.test(id)
        ? await this.fromSoundCloud(() => getSoundCloudArtist(this.soundcloud, id))
        : await this.youtube((upstream) => getArtist(upstream, id));
      this.keepTracks(loaded.value?.tracks ?? []);
      return loaded;
    });
    if (!artist) throw new NotFoundError('Artist not found.', 'ARTIST_NOT_FOUND');
    return withGenius(artist, await this.geniusOf(artist.name));
  }

  /** An album with its tracks. @throws 404 `ALBUM_NOT_FOUND`, 503 `CATALOG_UNAVAILABLE` */
  async album(id: string): Promise<AlbumDetails> {
    const album = await this.cached.serve(`album:${id}`, POLICIES.album, async () => {
      const loaded = SOUNDCLOUD_ID.test(id)
        ? await this.fromSoundCloud(() => getSoundCloudAlbum(this.soundcloud, id))
        : await this.youtube((upstream) => getAlbum(upstream, id));
      this.keepTracks(loaded.value?.tracks ?? []);
      return loaded;
    });
    if (!album) throw new NotFoundError('Album not found.', 'ALBUM_NOT_FOUND');
    return album;
  }

  /** A playlist with its tracks. @throws 404 `PLAYLIST_NOT_FOUND`, 503 `CATALOG_UNAVAILABLE` */
  async playlist(id: string): Promise<PlaylistDetails> {
    const playlist = await this.cached.serve(`playlist:${id}`, POLICIES.playlist, async () => {
      const loaded = SOUNDCLOUD_ID.test(id)
        ? await this.fromSoundCloud(() => getSoundCloudPlaylist(this.soundcloud, id))
        : await this.youtube((upstream) => getPlaylist(upstream, id));
      this.keepTracks(loaded.value?.tracks ?? []);
      return loaded;
    });
    if (!playlist) throw new NotFoundError('Playlist not found.', 'PLAYLIST_NOT_FOUND');
    return playlist;
  }

  /**
   * What the cache holds for an artist, album or playlist page, stale entries included, without
   * asking youtube or soundcloud: undefined on a miss, null when the provider has no such entity.
   * For pages that must stay cheap under a flood (the share pages from link level 1).
   */
  async cachedPage(kind: 'artist', id: string): Promise<ArtistDetails | null | undefined>;
  async cachedPage(kind: 'album', id: string): Promise<AlbumDetails | null | undefined>;
  async cachedPage(kind: 'playlist', id: string): Promise<PlaylistDetails | null | undefined>;
  async cachedPage(
    kind: 'artist' | 'album' | 'playlist',
    id: string,
  ): Promise<ArtistDetails | AlbumDetails | PlaylistDetails | null | undefined> {
    return this.cached.peek(`${kind}:${id}`);
  }

  /** The cached metadata of one track (`track:<id>`), without asking a provider; undefined on a miss. */
  async cachedTrack(id: string): Promise<Track | null | undefined> {
    if (!isTrackId(id)) return null;
    return (await this.cached.many<Track>([`track:${id}`])).get(`track:${id}`);
  }

  /** One track with its release year. @throws 404 `TRACK_NOT_FOUND`, 503 `CATALOG_UNAVAILABLE` */
  async track(id: string): Promise<TrackDetails> {
    const track = await this.cached.serve(`track-page:${id}`, POLICIES.track, async () => {
      const loaded = SOUNDCLOUD_ID.test(id)
        ? await this.fromSoundCloud(() => getSoundCloudTrack(this.soundcloud, id))
        : await this.youtube((upstream) => getTrack(upstream, id));
      if (loaded.value) this.keepTracks([trackOf(loaded.value)]);
      return loaded;
    });
    if (!track) throw new NotFoundError('Track not found.', 'TRACK_NOT_FOUND');
    return track;
  }

  /**
   * The metadata of track ids for other modules: `track:<id>` entries first (stale ones too),
   * the rest in batches of 50 (youtube `music/get_queue`, soundcloud `/tracks?ids=`). Ids the
   * provider does not know are left out and remembered for an hour; when a provider fails its
   * ids are left out and nothing is remembered. Never throws.
   */
  async tracks(ids: string[]): Promise<Map<string, Track>> {
    const wanted = [...new Set(ids.filter(isTrackId))];
    const cached = await this.cached.many<Track>(wanted.map((id) => `track:${id}`));
    const found = new Map<string, Track>();
    const youtube: string[] = [];
    const soundcloud: string[] = [];
    for (const id of wanted) {
      const entry = cached.get(`track:${id}`);
      if (entry) found.set(id, entry);
      else if (entry === undefined) (id.startsWith('sc:') ? soundcloud : youtube).push(id);
    }
    const batches: Promise<void>[] = [];
    for (let start = 0; start < youtube.length; start += YOUTUBE_BATCH) {
      batches.push(
        this.resolveBatch(youtube.slice(start, start + YOUTUBE_BATCH), found, (chunk) => this.youtubeTracks(chunk)),
      );
    }
    if (soundcloud.length > 0) {
      batches.push(
        this.resolveBatch(soundcloud, found, async (chunk) => {
          const numeric = chunk.flatMap((id) => parseSoundCloudTrackId(id) ?? []);
          return getSoundCloudTracks(this.soundcloud, numeric);
        }),
      );
    }
    await Promise.all(batches);
    return found;
  }

  private async resolveBatch(chunk: string[], found: Map<string, Track>, load: (chunk: string[]) => Promise<Track[]>) {
    let tracks: Track[];
    try {
      tracks = await load(chunk);
    } catch (err) {
      this.log.warn({ tag: 'catalog', err, count: chunk.length }, 'catalog track batch failed');
      return;
    }
    const byId = new Map(tracks.map((track) => [track.id, track]));
    this.keepTracks(tracks);
    for (const id of chunk) {
      const track = byId.get(id);
      if (track) {
        found.set(id, track);
        continue;
      }
      this.cached
        .putMissing(`track:${id}`)
        .catch((err: unknown) => this.log.warn({ tag: 'catalog', err }, 'missing track not cached'));
    }
  }

  // youtube refuses a whole get_queue batch for one unknown id: halve it until the unknown ones are alone
  private async youtubeTracks(ids: string[]): Promise<Track[]> {
    const loaded = await this.youtube((upstream) => getTracks(upstream, ids));
    if (loaded.value) return loaded.value;
    if (ids.length === 1) return [];
    const half = Math.ceil(ids.length / 2);
    const [first, second] = await Promise.all([
      this.youtubeTracks(ids.slice(0, half)),
      this.youtubeTracks(ids.slice(half)),
    ]);
    return [...first, ...second];
  }

  private keepTracks(tracks: Track[]): void {
    if (tracks.length === 0) return;
    Promise.all(
      tracks.map(({ type: _type, ...track }: Track & { type?: string }) =>
        this.cached.put(`track:${track.id}`, track, POLICIES.track),
      ),
    ).catch((err: unknown) => this.log.warn({ tag: 'catalog', err }, 'catalog tracks not cached'));
  }

  private async soundcloudHits(query: string): Promise<SoundCloudSearchHit[]> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<SoundCloudSearchHit[]>((resolve) => {
      timer = setTimeout(() => resolve([]), SOUNDCLOUD_SEARCH_MS);
    });
    try {
      return await Promise.race([searchSoundCloud(this.soundcloud, query), timeout]);
    } catch (err) {
      // the youtube hits are the answer without soundcloud
      this.log.debug({ tag: 'catalog', err }, 'soundcloud search skipped');
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  private async geniusOf(name: string): Promise<GeniusArtist | undefined> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), GENIUS_WAIT_MS);
    });
    try {
      return await Promise.race([this.genius.artist(name), timeout]);
    } catch (err) {
      // the page answers without genius
      this.log.warn({ tag: 'catalog', err }, 'genius lookup failed');
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fromSoundCloud<T>(load: () => Promise<T>): Promise<Loaded<T>> {
    try {
      return { value: await load() };
    } catch (err) {
      if (err instanceof SoundCloudError && err.status === 404) return { value: null };
      this.log.warn({ tag: 'catalog', err }, 'soundcloud failed');
      throw unavailable();
    }
  }

  /**
   * Runs `load` on up to 3 egresses until one answers without a failed request. An egress with a
   * failed request rests; an answer that came with failures is kept as degraded when no egress
   * does better. A 404 without failures is "not found".
   */
  private async youtube<T>(load: (upstream: Upstream) => Promise<T>): Promise<Loaded<T>> {
    const tried = new Set<string>();
    let degraded: { value: T } | undefined;
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const egress = this.egresses.pick(tried);
      if (!egress) break;
      tried.add(egress.name);
      const failures: Failure[] = [];
      try {
        const value = await load(this.upstreamOf(egress, failures));
        if (failures.length === 0) return { value };
        degraded = { value };
        this.rest(egress, failures[0]!);
      } catch (err) {
        if (!(err instanceof InnertubeError)) throw err;
        if (failures.length === 0) {
          if (err.status === 404) return { value: null };
          this.log.warn({ tag: 'catalog', err }, 'youtube music refused a catalog request');
          throw unavailable();
        }
        this.rest(egress, failures[0]!);
      }
    }
    if (degraded) return { ...degraded, degraded: true };
    this.log.warn({ tag: 'catalog', tried: [...tried] }, 'youtube music failed on every egress');
    throw unavailable();
  }

  private upstreamOf(egress: Egress, failures: Failure[]): Upstream {
    return {
      fetch: (url, init) => {
        this.counters.count('youtube', egress.name, 'req');
        return egress.fetch(url, init);
      },
      visitorData: () => this.visitors.get(egress),
      resetVisitorData: () => this.visitors.reset(egress.name),
      failed: (status, reason, bot = false) => {
        failures.push({ status, reason, bot });
        this.counters.count('youtube', egress.name, bot ? 'bot' : 'err');
      },
    };
  }

  private rest(egress: Egress, failure: Failure): void {
    this.egresses.rest(egress.name);
    this.log.warn({ tag: 'catalog', egress: egress.name, ...failure }, 'catalog egress rests for 10 minutes');
  }
}
