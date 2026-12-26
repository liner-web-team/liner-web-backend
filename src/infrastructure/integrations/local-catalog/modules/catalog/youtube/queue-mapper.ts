import type { Track } from '../../../platform/shared/index.js';
import { sanitizeTrackSnapshot } from '../../../platform/tracks/track-snapshot.js';
import type { TrackDetails } from '../catalog.schemas.js';
import { asArray, asRecord, opt, type JsonRecord } from '../json.js';
import { getRuns, getText, runsToAlbum, runsToArtists } from './runs.js';
import { coverFromThumbnail } from './thumbnail.js';
import { hasExplicitBadge, parseDurationMs, type TrackArtist } from './track-mapper.js';

function panelRenderer(raw: unknown): JsonRecord | undefined {
  const record = asRecord(raw);
  return (
    asRecord(record?.playlistPanelVideoRenderer) ??
    asRecord(asRecord(asRecord(record?.playlistPanelVideoWrapperRenderer)?.primaryRenderer)?.playlistPanelVideoRenderer)
  );
}

function bylineOf(renderer: JsonRecord): JsonRecord | undefined {
  return asRecord(renderer.longBylineText) ?? asRecord(renderer.shortBylineText) ?? asRecord(renderer.bylineText);
}

function getQueueItems(response: unknown): unknown[] {
  const contents = asRecord(asRecord(response)?.contents);
  const singleColumn = asRecord(contents?.singleColumnMusicWatchNextResultsRenderer);
  const watchNext = asRecord(asRecord(singleColumn?.tabbedRenderer)?.watchNextTabbedResultsRenderer);
  for (const tab of asArray(watchNext?.tabs)) {
    const queue = asRecord(asRecord(asRecord(asRecord(tab)?.tabRenderer)?.content)?.musicQueueRenderer);
    const panel = asArray(asRecord(asRecord(queue?.content)?.playlistPanelRenderer)?.contents);
    if (panel.length > 0) return panel;
  }
  const direct = asArray(asRecord(singleColumn?.playlistPanelRenderer)?.contents);
  if (direct.length > 0) return direct;
  const twoColumn = asRecord(contents?.twoColumnWatchNextResults);
  return asArray(asRecord(asRecord(twoColumn?.playlist)?.playlist)?.contents);
}

// the asked video's row; the selected one can be its music video counterpart with another id
function getTrackItem(response: unknown, videoId: string): unknown {
  return getQueueItems(response).find((item) => panelRenderer(item)?.videoId === videoId);
}

/** The rows of a `music/get_queue` answer, one per asked video youtube knows. */
export function getBatchItems(response: unknown): unknown[] {
  return asArray(asRecord(response)?.queueDatas).map((data) => asRecord(data)?.content);
}

function plainArtists(runs: JsonRecord[], byline: JsonRecord | undefined): TrackArtist[] {
  const run = runs.find((candidate) => {
    const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
    return Boolean(text) && text !== '•' && !/^\d{4}$/.test(text);
  });
  const name = typeof run?.text === 'string' ? run.text.trim() : getText(byline)?.split('•')[0]?.trim();
  return name ? [{ id: null, name }] : [];
}

/**
 * A queue row (`playlistPanelVideoRenderer`, of `next` and `music/get_queue`) as a track:
 * artists the linked artist pages, else the linked channels, else the first plain byline part.
 */
export function mapQueueTrack(raw: unknown): Track | null {
  const renderer = panelRenderer(raw);
  if (!renderer) return null;
  const runs = getRuns(bylineOf(renderer));
  const artists = runsToArtists(runs, (type) => type === 'MUSIC_PAGE_TYPE_ARTIST');
  const channels = runsToArtists(runs, (type) => type === 'MUSIC_PAGE_TYPE_USER_CHANNEL');
  const credited =
    artists.length > 0 ? artists : channels.length > 0 ? channels : plainArtists(runs, bylineOf(renderer));
  return (
    sanitizeTrackSnapshot({
      id: renderer.videoId,
      title: getText(renderer.title),
      artists: credited,
      album: runsToAlbum(runs),
      durationMs: parseDurationMs(getText(renderer.lengthText) ?? getText(renderer.duration) ?? '') ?? null,
      cover: coverFromThumbnail(renderer.thumbnail),
      explicit: hasExplicitBadge(renderer),
    }) ?? null
  );
}

/** The asked video of a `next` answer with its release year (the byline's four digit part). */
export function mapTrackDetails(response: unknown, videoId: string): TrackDetails | null {
  const raw = getTrackItem(response, videoId);
  const track = mapQueueTrack(raw);
  if (!track) return null;
  const releaseDate = getRuns(bylineOf(panelRenderer(raw) ?? {}))
    .map((run) => run.text)
    .find((text): text is string => typeof text === 'string' && /^\d{4}$/.test(text));
  return { ...track, ...opt('releaseDate', releaseDate) };
}
