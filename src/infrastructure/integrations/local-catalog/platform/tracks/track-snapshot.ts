import { isTrackId } from './track-id.js';
import type { Track } from './track-schema.js';

const MAX_TEXT_LENGTH = 500;
const MAX_ARTISTS = 20;

// what clients and old rows used to fill unknown fields with; read as "unknown", never stored again
const PLACEHOLDER_TITLE = 'Unknown Track';
const PLACEHOLDER_ARTIST_ID = 'unknown';
const PLACEHOLDER_ARTIST_NAME = 'Unknown Artist';

const AUDIO_VARIANTS = new Set(['music-video', 'premium-only']);

const ARTWORK_HOSTS = [
  /^i\.ytimg\.com$/,
  /^i\d\.ytimg\.com$/,
  /(^|\.)googleusercontent\.com$/,
  /(^|\.)ggpht\.com$/,
  /(^|\.)sndcdn\.com$/,
];

function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= MAX_TEXT_LENGTH ? trimmed : undefined;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function positiveInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? Math.round(value) : null;
}

function isAudioVariant(value: unknown): value is NonNullable<Track['audioVariant']> {
  return typeof value === 'string' && AUDIO_VARIANTS.has(value);
}

/** True for https artwork on the image cdns of youtube, youtube music and soundcloud. */
export function isAllowedArtworkUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ARTWORK_HOSTS.some((host) => host.test(url.hostname));
  } catch {
    // not a url at all
    return false;
  }
}

/**
 * Turns untrusted track data (a request body, a jsonb snapshot column) into a {@link Track},
 * or undefined when it is not a usable track.
 *
 * Refused: an id that is not a youtube / `sc:` id (or not `expectedId`), no title, no named
 * artist, the old `Unknown Track` placeholder. Dropped: artwork off the known cdns, an album
 * without id or title, an `audioVariant` it does not know, unknown fields. Unknown duration, artwork size and artist ids become null.
 * Every text is trimmed and at most 500 chars, at most 20 artists are kept.
 */
export function sanitizeTrackSnapshot(raw: unknown, expectedId?: string): Track | undefined {
  const input = record(raw);
  const id = isTrackId(input?.id) ? input.id : undefined;
  const title = text(input?.title);
  if (!input || !id || !title || title === PLACEHOLDER_TITLE || (expectedId !== undefined && id !== expectedId)) {
    return undefined;
  }

  const artists = (Array.isArray(input.artists) ? input.artists : []).slice(0, MAX_ARTISTS).flatMap((artist) => {
    const entry = record(artist);
    const name = text(entry?.name);
    if (!name || name === PLACEHOLDER_ARTIST_NAME) return [];
    const artistId = text(entry?.id);
    return [{ id: artistId && artistId !== PLACEHOLDER_ARTIST_ID ? artistId : null, name }];
  });
  if (artists.length === 0) return undefined;

  const albumInput = record(input.album);
  const albumId = text(albumInput?.id);
  const albumTitle = text(albumInput?.title);
  const coverInput = record(input.cover);
  const coverUrl = isAllowedArtworkUrl(coverInput?.url) ? coverInput.url : undefined;

  return {
    id,
    title,
    artists,
    durationMs: positiveInt(input.durationMs),
    ...(albumId && albumTitle ? { album: { id: albumId, title: albumTitle } } : {}),
    ...(coverUrl
      ? { cover: { url: coverUrl, width: positiveInt(coverInput?.width), height: positiveInt(coverInput?.height) } }
      : {}),
    ...(typeof input.explicit === 'boolean' ? { explicit: input.explicit } : {}),
    ...(isAudioVariant(input.audioVariant) ? { audioVariant: input.audioVariant } : {}),
  };
}

/**
 * Reads a track snapshot from a jsonb column with the same rules as {@link sanitizeTrackSnapshot}.
 * Rows written before the rules (placeholders, `durationMs: 0`, foreign artwork) come out clean;
 * undefined means the row holds no usable track and the caller answers without it.
 *
 * @param trackId the row's own track id column: a snapshot of another track is not this track
 */
export function trackFromDb(raw: unknown, trackId: string): Track | undefined {
  return sanitizeTrackSnapshot(raw, trackId);
}
