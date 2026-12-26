import type { Track } from '../../../platform/shared/index.js';
import { sanitizeTrackSnapshot } from '../../../platform/tracks/track-snapshot.js';
import { asArray, asRecord, type JsonRecord } from '../json.js';
import { getRuns, getText, runsToAlbum, runsToArtists } from './runs.js';
import { coverFromThumbnail, videoThumbnailCover } from './thumbnail.js';

/** A credited artist; `id` is null when youtube links no page for it. */
export type TrackArtist = Track['artists'][number];

/** True when the renderer (or anything inside it) carries the explicit badge. */
export function hasExplicitBadge(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasExplicitBadge);
  const record = asRecord(value);
  if (!record) return false;
  if (asRecord(asRecord(record.musicInlineBadgeRenderer)?.icon)?.iconType === 'MUSIC_EXPLICIT_BADGE') return true;
  return Object.values(record).some(hasExplicitBadge);
}

/** `3:21` or `1:02:03` in ms; undefined for anything else (and for 0:00). */
export function parseDurationMs(value: string): number | undefined {
  const parts = value.trim().split(':');
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d{1,3}$/.test(part))) return undefined;
  const numbers = parts.map(Number);
  const seconds = numbers[numbers.length - 1]!;
  const minutes = numbers[numbers.length - 2]!;
  const hours = parts.length === 3 ? numbers[0]! : 0;
  if (seconds > 59 || (parts.length === 3 && minutes > 59)) return undefined;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total * 1000 : undefined;
}

/** The first run that is a duration, in ms; null when none is. */
export function durationFromRuns(runs: JsonRecord[]): number | null {
  for (const run of runs) {
    const duration = typeof run.text === 'string' ? parseDurationMs(run.text) : undefined;
    if (duration !== undefined) return duration;
  }
  return null;
}

function columnText(renderer: JsonRecord, key: string, rendererKey: string, index: number): JsonRecord | undefined {
  const column = asRecord(asArray(renderer[key])[index]);
  return asRecord(asRecord(column?.[rendererKey])?.text);
}

function flexRuns(renderer: JsonRecord): JsonRecord[] {
  return asArray(renderer.flexColumns).flatMap((_, index) =>
    getRuns(columnText(renderer, 'flexColumns', 'musicResponsiveListItemFlexColumnRenderer', index)),
  );
}

function fixedRuns(renderer: JsonRecord): JsonRecord[] {
  return asArray(renderer.fixedColumns).flatMap((_, index) =>
    getRuns(columnText(renderer, 'fixedColumns', 'musicResponsiveListItemFixedColumnRenderer', index)),
  );
}

function watchVideoId(value: unknown): string | undefined {
  const videoId = asRecord(asRecord(value)?.watchEndpoint)?.videoId;
  return typeof videoId === 'string' ? videoId : undefined;
}

function resolveVideoId(renderer: JsonRecord, titleRun: JsonRecord | undefined): string | undefined {
  const playlistVideoId = asRecord(renderer.playlistItemData)?.videoId;
  if (typeof playlistVideoId === 'string') return playlistVideoId;
  const overlay = asRecord(asRecord(asRecord(renderer.overlay)?.musicItemThumbnailOverlayRenderer)?.content);
  const playButton = asRecord(overlay?.musicPlayButtonRenderer);
  return (
    watchVideoId(titleRun?.navigationEndpoint) ??
    watchVideoId(playButton?.playNavigationEndpoint) ??
    watchVideoId(renderer.onTap) ??
    watchVideoId(renderer.navigationEndpoint)
  );
}

// the first segment of a search row names what the hit is, not who made it
const RESULT_TYPE_LABELS = new Set([
  'song',
  'video',
  'episode',
  'podcast',
  'single',
  'ep',
  'album',
  'playlist',
  'artist',
  'profile',
]);

const ARTIST_JOINERS = /^\s*(?:,|&|and|x|feat\.?|ft\.?)\s*$/i;

function splitSegments(runs: JsonRecord[]): JsonRecord[][] {
  const segments: JsonRecord[][] = [[]];
  for (const run of runs) {
    const text = typeof run.text === 'string' ? run.text : '';
    if (text.trim() === '•') segments.push([]);
    else segments[segments.length - 1]!.push(run);
  }
  return segments.filter((segment) => segment.some((run) => typeof run.text === 'string' && run.text.trim()));
}

function segmentText(segment: JsonRecord[]): string {
  return segment
    .map((run) => (typeof run.text === 'string' ? run.text : ''))
    .join('')
    .trim();
}

/**
 * The artists of a row whose artists are not all linked: the first `•` segment after the result
 * type label, split on `,` and ` & `, linked runs keeping their id. `[]` when that segment is a
 * duration or missing (never the label `Song` or `3:21` as an artist).
 */
export function fallbackArtistsFromRuns(runs: JsonRecord[]): TrackArtist[] {
  const segments = splitSegments(runs);
  if (segments.length > 1 && RESULT_TYPE_LABELS.has(segmentText(segments[0]!).toLowerCase())) segments.shift();
  const segment = segments[0];
  if (!segment || parseDurationMs(segmentText(segment)) !== undefined) return [];
  return segment.flatMap((run): TrackArtist[] => {
    const text = typeof run.text === 'string' ? run.text.trim() : '';
    if (!text || ARTIST_JOINERS.test(text)) return [];
    const linked = runsToArtists([run]);
    if (linked.length > 0) return linked;
    return text
      .split(/\s*(?:,|\s&\s)\s*/)
      .map((name) => name.trim())
      .filter(Boolean)
      .map((name) => ({ id: null, name }));
  });
}

/**
 * A track row (`musicResponsiveListItemRenderer`) of a search, album, playlist or artist page.
 * Artists: the linked ones, else `fallbackArtists` (the album's), else the unlinked names of the
 * second column. Null when the row has no video id, no title or no artist.
 */
export function mapInnertubeTrack(raw: unknown, fallbackArtists: TrackArtist[] = []): Track | null {
  const item = asRecord(raw);
  const renderer = asRecord(item?.musicResponsiveListItemRenderer) ?? item;
  if (!renderer) return null;

  const titleColumn = columnText(renderer, 'flexColumns', 'musicResponsiveListItemFlexColumnRenderer', 0);
  const title = getText(titleColumn) ?? getText(renderer.title);
  const id = resolveVideoId(renderer, getRuns(titleColumn)[0]);
  if (!id || !title) return null;

  const metadataRuns = flexRuns(renderer);
  const rowArtists = runsToArtists(metadataRuns);
  const artists =
    rowArtists.length > 0
      ? rowArtists
      : fallbackArtists.length > 0
        ? fallbackArtists
        : fallbackArtistsFromRuns(
            getRuns(columnText(renderer, 'flexColumns', 'musicResponsiveListItemFlexColumnRenderer', 1)),
          );

  return (
    sanitizeTrackSnapshot({
      id,
      title,
      artists,
      album: runsToAlbum(metadataRuns),
      durationMs: durationFromRuns([...metadataRuns, ...fixedRuns(renderer)]),
      cover: coverFromThumbnail(renderer.thumbnail) ?? videoThumbnailCover(id),
      explicit: hasExplicitBadge(renderer),
    }) ?? null
  );
}
