import type { Track } from '../../../platform/shared/index.js';
import type { AlbumDetails, ArtistDetails, PlaylistDetails, TrackDetails } from '../catalog.schemas.js';
import { asArray, asRecord, numberValue, opt, trimmedString, type JsonRecord } from '../json.js';
import { SoundCloudError, type SoundCloudClient } from './soundcloud-client.js';
import {
  parseSoundCloudPlaylistId,
  parseSoundCloudTrackId,
  parseSoundCloudUserId,
  soundCloudPlaylistId,
} from './soundcloud-ids.js';
import {
  mapSoundCloudArtist,
  mapSoundCloudRelease,
  mapSoundCloudTrack,
  mapSoundCloudTracks,
  soundCloudCover,
  soundCloudPlaylistCover,
  soundCloudReleaseType,
  soundCloudYear,
} from './soundcloud-mappers.js';

const ARTIST_TRACK_LIMIT = '50';
const ARTIST_TOP_LIMIT = '10';
const SEARCH_LIMIT = '20';
// tracks per `/tracks?ids=` request
const SOUNDCLOUD_BATCH = 50;
const UNPLAYABLE_POLICIES = new Set(['SNIP', 'BLOCK']);

/** A soundcloud search hit with what the search merge weighs besides the track. */
export interface SoundCloudSearchHit {
  track: Track;
  uploader: string;
  /** the artist the label filed the upload under */
  publisherArtist?: string;
  plays: number;
}

function notFound(entity: string): SoundCloudError {
  return new SoundCloudError(`${entity} was not found.`, 404);
}

async function record(
  client: SoundCloudClient,
  path: string,
  params: Record<string, string> = {},
): Promise<JsonRecord> {
  const body = asRecord(await client.json(path, params));
  if (!body) throw new SoundCloudError(`SoundCloud ${path} returned no data.`, 502);
  return body;
}

// a listing of an artist page that fails leaves that part empty, the page still opens
async function collection(client: SoundCloudClient, path: string, limit: string): Promise<unknown[]> {
  try {
    return asArray((await record(client, path, { limit, linked_partitioning: '1' })).collection);
  } catch {
    return [];
  }
}

function isPlayable(rawTrack: unknown): boolean {
  const track = asRecord(rawTrack);
  if (!track || track.streamable === false) return false;
  const policy = trimmedString(track.policy)?.toUpperCase();
  return !policy || !UNPLAYABLE_POLICIES.has(policy);
}

/** Playable soundcloud tracks for a query (previews and blocked tracks left out). */
export async function searchSoundCloud(client: SoundCloudClient, query: string): Promise<SoundCloudSearchHit[]> {
  const body = await record(client, '/search/tracks', { q: query, limit: SEARCH_LIMIT });
  return asArray(body.collection)
    .filter(isPlayable)
    .flatMap((raw) => {
      const track = mapSoundCloudTrack(raw);
      const item = asRecord(raw);
      const uploader = trimmedString(asRecord(item?.user)?.username);
      if (!track || !item || !uploader) return [];
      const publisherArtist = trimmedString(asRecord(item.publisher_metadata)?.artist);
      return [
        { track, uploader, ...opt('publisherArtist', publisherArtist), plays: numberValue(item.playback_count) ?? 0 },
      ];
    });
}

/**
 * An artist page from the user, their top tracks, uploads and sets (sets split into albums and
 * singles / EPs by `set_type`).
 * @throws SoundCloudError 404 for an unknown or non-soundcloud artist id
 */
export async function getSoundCloudArtist(client: SoundCloudClient, artistId: string): Promise<ArtistDetails> {
  const userId = parseSoundCloudUserId(artistId);
  if (!userId) throw notFound('Artist');
  const [user, topTracks, uploads, releases] = await Promise.all([
    record(client, `/users/${userId}`),
    collection(client, `/users/${userId}/toptracks`, ARTIST_TOP_LIMIT),
    collection(client, `/users/${userId}/tracks`, ARTIST_TRACK_LIMIT),
    collection(client, `/users/${userId}/albums`, ARTIST_TRACK_LIMIT),
  ]);
  const artist = mapSoundCloudArtist(user);
  if (!artist) throw notFound('Artist');
  const albums: ArtistDetails['albums'] = [];
  const singles: ArtistDetails['singles'] = [];
  for (const raw of releases) {
    const release = mapSoundCloudRelease(raw);
    if (!release) continue;
    const releaseType = soundCloudReleaseType(raw);
    if (releaseType === 'album') albums.push(release);
    else singles.push({ ...release, releaseType });
  }
  const seen = new Set<string>();
  return {
    type: 'artist',
    id: artist.id,
    name: trimmedString(user.full_name) ?? artist.name,
    ...opt('cover', soundCloudCover(user.avatar_url)),
    ...opt('followers', numberValue(user.followers_count)),
    ...opt('bio', trimmedString(user.description)),
    verified: user.verified === true,
    tracks: [...mapSoundCloudTracks(topTracks), ...mapSoundCloudTracks(uploads)].filter(
      (track) => !seen.has(track.id) && Boolean(seen.add(track.id)),
    ),
    albums,
    singles,
  };
}

async function loadSet(client: SoundCloudClient, setId: string, kind: 'Album' | 'Playlist') {
  const playlistId = parseSoundCloudPlaylistId(setId);
  if (!playlistId) throw notFound(kind);
  const set = await record(client, `/playlists/${playlistId}`, { representation: 'full' });
  const title = trimmedString(set.title);
  if (!title) throw notFound(kind);
  const rawTracks = asArray(set.tracks)
    .map(asRecord)
    .filter((raw): raw is JsonRecord => raw !== undefined);
  // a long set lists only its first tracks in full, the rest as bare ids
  const stubs = rawTracks.flatMap((raw) =>
    typeof raw.id === 'number' && typeof raw.title !== 'string' ? [raw.id] : [],
  );
  const hydrated = new Map((await getSoundCloudTracks(client, stubs)).map((track) => [track.id, track]));
  const tracks = rawTracks.flatMap((raw) => {
    const id = numberValue(raw.id);
    const full = id === undefined ? undefined : hydrated.get(`sc:${id}`);
    return full ?? mapSoundCloudTrack(raw) ?? [];
  });
  return {
    set,
    summary: {
      id: soundCloudPlaylistId(Number(playlistId)),
      title,
      ...opt('year', soundCloudYear(set)),
      ...opt('cover', soundCloudPlaylistCover(set)),
      trackCount: numberValue(set.track_count) ?? tracks.length,
      tracks,
    },
  };
}

/** A set as an album, its uploader as the artist. @throws SoundCloudError 404 */
export async function getSoundCloudAlbum(client: SoundCloudClient, albumId: string): Promise<AlbumDetails> {
  const { set, summary } = await loadSet(client, albumId, 'Album');
  const artist = mapSoundCloudArtist(set.user);
  return { type: 'album', ...summary, artists: artist ? [artist] : [] };
}

/** A set as a playlist, its uploader as the author. @throws SoundCloudError 404 */
export async function getSoundCloudPlaylist(client: SoundCloudClient, playlistId: string): Promise<PlaylistDetails> {
  const { set, summary } = await loadSet(client, playlistId, 'Playlist');
  return {
    type: 'playlist',
    ...summary,
    ...opt('author', mapSoundCloudArtist(set.user)?.name),
    ...opt('description', trimmedString(set.description)),
  };
}

/** One track with its release year. @throws SoundCloudError 404 */
export async function getSoundCloudTrack(client: SoundCloudClient, trackId: string): Promise<TrackDetails> {
  const numericId = parseSoundCloudTrackId(trackId);
  if (!numericId) throw notFound('Track');
  const body = await record(client, `/tracks/${numericId}`);
  const track = mapSoundCloudTrack(body);
  if (!track) throw notFound('Track');
  const year = soundCloudYear(body);
  return { ...track, ...opt('releaseDate', year === undefined ? undefined : String(year)) };
}

/**
 * The tracks of up to 50 numeric ids per `/tracks?ids=` request; ids soundcloud does not know are
 * left out. @throws SoundCloudError when a request fails
 */
export async function getSoundCloudTracks(client: SoundCloudClient, ids: (number | string)[]): Promise<Track[]> {
  const tracks: Track[] = [];
  for (let start = 0; start < ids.length; start += SOUNDCLOUD_BATCH) {
    const chunk = ids.slice(start, start + SOUNDCLOUD_BATCH);
    tracks.push(...mapSoundCloudTracks(await client.json('/tracks', { ids: chunk.join(',') })));
  }
  return tracks;
}
