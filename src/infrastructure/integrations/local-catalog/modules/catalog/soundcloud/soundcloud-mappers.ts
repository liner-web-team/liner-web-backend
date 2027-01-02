import type { Cover, Track } from '../../../platform/shared/index.js';
import { isAllowedArtworkUrl, sanitizeTrackSnapshot } from '../../../platform/tracks/track-snapshot.js';
import type { ArtistAlbum, ArtistSingle } from '../catalog.schemas.js';
import { asArray, asRecord, numberValue, opt, trimmedString, type JsonRecord } from '../json.js';
import { soundCloudPlaylistId, soundCloudTrackId, soundCloudUserId } from './soundcloud-ids.js';

const ARTWORK_SIZE = 500;
const ARTWORK_VARIANT = /-(?:large|t\d+x\d+|crop|original)(?=\.[a-z]+$)/i;

/** Soundcloud artwork at 500x500 (its `-t500x500` variant). */
export function soundCloudCover(rawUrl: unknown): Cover | undefined {
  const url = trimmedString(rawUrl)?.replace(ARTWORK_VARIANT, `-t${ARTWORK_SIZE}x${ARTWORK_SIZE}`);
  return url && isAllowedArtworkUrl(url) ? { url, width: ARTWORK_SIZE, height: ARTWORK_SIZE } : undefined;
}

/** A soundcloud user as a credited artist (`sc_user_<n>`, the username). */
export function mapSoundCloudArtist(rawUser: unknown): { id: string; name: string } | undefined {
  const user = asRecord(rawUser);
  const id = numberValue(user?.id);
  const name = trimmedString(user?.username);
  return id !== undefined && name ? { id: soundCloudUserId(id), name } : undefined;
}

/** A soundcloud track as a {@link Track} (`sc:<n>`); null without an id, a title or an uploader. */
export function mapSoundCloudTrack(rawTrack: unknown): Track | null {
  const track = asRecord(rawTrack);
  const id = numberValue(track?.id);
  if (!track || id === undefined) return null;
  const artist = mapSoundCloudArtist(track.user);
  return (
    sanitizeTrackSnapshot({
      id: soundCloudTrackId(id),
      title: track.title,
      artists: artist ? [artist] : [],
      // a preview (policy SNIP) has the 30 s clip as its duration
      durationMs: numberValue(track.full_duration) ?? numberValue(track.duration) ?? null,
      cover: soundCloudCover(track.artwork_url) ?? soundCloudCover(asRecord(track.user)?.avatar_url),
      ...(asRecord(track.publisher_metadata)?.explicit === true ? { explicit: true } : {}),
    }) ?? null
  );
}

/** Every mappable track of a list. */
export function mapSoundCloudTracks(rawTracks: unknown): Track[] {
  return asArray(rawTracks).flatMap((raw) => mapSoundCloudTrack(raw) ?? []);
}

/** The release year of a set or track: its release date, display date or upload date. */
export function soundCloudYear(record: JsonRecord): number | undefined {
  const date =
    trimmedString(record.release_date) ?? trimmedString(record.display_date) ?? trimmedString(record.created_at);
  const year = date ? Number.parseInt(date.slice(0, 4), 10) : Number.NaN;
  return Number.isFinite(year) && year > 1900 ? year : undefined;
}

/** A set's artwork, else its first track's, else the uploader's avatar. */
export function soundCloudPlaylistCover(record: JsonRecord): Cover | undefined {
  const firstTrack = asRecord(asArray(record.tracks)[0]);
  return (
    soundCloudCover(record.artwork_url) ??
    soundCloudCover(firstTrack?.artwork_url) ??
    soundCloudCover(asRecord(record.user)?.avatar_url)
  );
}

/** A set of an artist page as an album entry (`sc_playlist_<n>`). */
export function mapSoundCloudRelease(rawPlaylist: unknown): ArtistAlbum | null {
  const record = asRecord(rawPlaylist);
  const id = numberValue(record?.id);
  const title = trimmedString(record?.title);
  if (!record || id === undefined || !title) return null;
  return {
    id: soundCloudPlaylistId(id),
    title,
    ...opt('year', soundCloudYear(record)),
    ...opt('cover', soundCloudPlaylistCover(record)),
    ...opt('trackCount', numberValue(record.track_count)),
  };
}

/** Whether a set is an album, a single or an EP (`set_type`). */
export function soundCloudReleaseType(rawPlaylist: unknown): ArtistSingle['releaseType'] | 'album' {
  const setType = trimmedString(asRecord(rawPlaylist)?.set_type)?.toLowerCase();
  if (setType === 'single') return 'single';
  if (setType === 'ep') return 'ep';
  return 'album';
}
