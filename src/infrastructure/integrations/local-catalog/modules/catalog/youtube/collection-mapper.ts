import type { Cover, Track } from '../../../platform/shared/index.js';
import type { AlbumDetails, PlaylistDetails } from '../catalog.schemas.js';
import { asRecord, findFirst, opt, trimmedString, walkRecords, type JsonRecord } from '../json.js';
import { audioVariantOf } from './audio-variant.js';
import { getRuns, getText, runPageType, runsToArtists, yearFromRuns } from './runs.js';
import { coverFromThumbnail } from './thumbnail.js';
import { mapInnertubeTrack, type TrackArtist } from './track-mapper.js';

/**
 * Every track row of a browse answer, once per video, in page order. With `markAudioVariants`
 * (album pages) a music video or premium only row says so in `audioVariant`.
 */
export function mapInnertubeBrowseTracks(
  body: unknown,
  fallbackArtists: TrackArtist[] = [],
  markAudioVariants = false,
): Track[] {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  walkRecords(body, (record) => {
    if (!record.musicResponsiveListItemRenderer) return false;
    const track = mapInnertubeTrack(record, fallbackArtists);
    if (track && !seen.has(track.id)) {
      seen.add(track.id);
      const audioVariant = markAudioVariants ? audioVariantOf(record) : undefined;
      tracks.push(audioVariant ? { ...track, audioVariant } : track);
    }
    return true;
  });
  return tracks;
}

function trackCountFrom(value: unknown): number | undefined {
  const match = getText(value)?.match(/([\d,]+)\s+tracks?/i);
  return match ? Number(match[1]!.replace(/,/g, '')) : undefined;
}

/** The page's own artwork (`microformatDataRenderer`), used where the header has none. */
export function microformatCover(body: unknown, isArtist = false): Cover | undefined {
  return coverFromThumbnail(findFirst(body, 'microformatDataRenderer')?.thumbnail, isArtist);
}

/** An album page (`browse` of `MPREb_…`); null without a title or a linked artist. */
export function mapInnertubeAlbumDetails(id: string, body: unknown): AlbumDetails | null {
  const header = findFirst(body, 'musicResponsiveHeaderRenderer');
  const title = getText(header?.title);
  const artists = runsToArtists(getRuns(header?.straplineTextOne), (type) => type === 'MUSIC_PAGE_TYPE_ARTIST');
  if (!title || artists.length === 0) return null;
  const cover = coverFromThumbnail(header?.thumbnail);
  const tracks = mapInnertubeBrowseTracks(body, artists, true);
  // the rows show the video frame; the album's own artwork and album are the better ones
  for (const track of tracks) {
    if (cover) track.cover = cover;
    track.album ??= { id, title };
  }
  return {
    type: 'album',
    id,
    title,
    artists,
    ...opt('year', yearFromRuns(header?.subtitle)),
    ...opt('cover', cover),
    ...opt('trackCount', trackCountFrom(header?.secondSubtitle)),
    tracks,
  };
}

const NOISE_PATTERNS = [
  /^(playlist|плейлист|album|альбом|ep|single|сингл|сборник|радио)$/i,
  /^\d{4}$/,
  /^\d+\s*(tracks?|songs?|трек|треков|пісень|пісні)/i,
];

function isNoise(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed === '•' || trimmed === '-' || trimmed === '—') return true;
  return NOISE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function splitParts(value: unknown): string[] {
  return (getText(value) ?? '')
    .split('•')
    .map((part) => part.trim())
    .filter(Boolean);
}

function playlistMetadata(header: JsonRecord | undefined): { author?: string; description?: string } {
  if (!header) return {};
  const runs = [...getRuns(header.straplineTextOne), ...getRuns(header.subtitle)];
  const channelRun = runs.find((run) => {
    const type = runPageType(run);
    return (
      (type === 'MUSIC_PAGE_TYPE_USER_CHANNEL' || type === 'MUSIC_PAGE_TYPE_ARTIST') &&
      typeof run.text === 'string' &&
      Boolean(run.text.trim())
    );
  });
  const parts = [...splitParts(header.straplineTextOne), ...splitParts(header.subtitle)];
  // a user's playlist names its owner only in the avatar stack
  const owner = trimmedString(asRecord(asRecord(asRecord(header.facepile)?.avatarStackViewModel)?.text)?.content);
  const author = trimmedString(channelRun?.text) ?? owner ?? parts.find((part) => !isNoise(part));
  const remaining = parts.filter((part) => part !== author && !isNoise(part));
  const description =
    getText(asRecord(asRecord(header.description)?.musicDescriptionShelfRenderer)?.description) ??
    getText(header.description) ??
    (remaining.length > 0 ? remaining.join(', ') : undefined);
  return { ...opt('author', author), ...opt('description', description) };
}

/**
 * A playlist page (`browse` of `VL…`) with the tracks of its first page; the caller appends the
 * continuation pages. Null without a title.
 */
export function mapInnertubePlaylistDetails(id: string, body: unknown): PlaylistDetails | null {
  const header = findFirst(body, 'musicResponsiveHeaderRenderer');
  const title = getText(header?.title);
  if (!title) return null;
  return {
    type: 'playlist',
    id,
    title,
    ...playlistMetadata(header),
    ...opt('year', yearFromRuns(header?.subtitle)),
    ...opt('cover', coverFromThumbnail(header?.thumbnail) ?? microformatCover(body)),
    ...opt('trackCount', trackCountFrom(header?.secondSubtitle)),
    tracks: mapInnertubeBrowseTracks(body),
  };
}

function commandToken(endpoint: unknown): string | undefined {
  return trimmedString(findFirst(endpoint, 'continuationCommand')?.token);
}

/** The token of the next page of a browse answer, in any of the shapes youtube uses. */
export function continuationToken(body: unknown): string | undefined {
  return (
    commandToken(findFirst(body, 'continuationItemRenderer')?.continuationEndpoint) ??
    trimmedString(findFirst(body, 'continuationCommand')?.token) ??
    trimmedString(findFirst(body, 'nextContinuationData')?.continuation) ??
    trimmedString(findFirst(body, 'reloadContinuationData')?.continuation)
  );
}
