import { sanitizeTrackSnapshot } from '../../../platform/tracks/track-snapshot.js';
import type { SearchItem } from '../catalog.schemas.js';
import { asArray, asRecord, opt, trimmedString, type JsonRecord } from '../json.js';
import { getBrowseEndpoint, getPageType, getRuns, getText, runsToAlbum, runsToArtists, yearFromRuns } from './runs.js';
import { coverFromThumbnail } from './thumbnail.js';
import {
  durationFromRuns,
  hasExplicitBadge,
  mapInnertubeTrack,
  parseDurationMs,
  type TrackArtist,
} from './track-mapper.js';

function endpointFrom(
  card: JsonRecord,
  titleRun: JsonRecord | undefined,
  kind: string,
  idKey: string,
): JsonRecord | undefined {
  const candidates = [card.onTap, titleRun?.navigationEndpoint, card.navigationEndpoint];
  const overlay = asRecord(asRecord(asRecord(card.thumbnailOverlay)?.musicItemThumbnailOverlayRenderer)?.content);
  candidates.push(asRecord(overlay?.musicPlayButtonRenderer)?.playNavigationEndpoint);
  for (const button of asArray(card.buttons)) {
    const renderer = asRecord(asRecord(button)?.buttonRenderer);
    candidates.push(renderer?.command, renderer?.navigationEndpoint);
  }
  for (const candidate of candidates) {
    const endpoint = asRecord(asRecord(candidate)?.[kind]);
    if (typeof endpoint?.[idKey] === 'string') return endpoint;
  }
  return undefined;
}

function plainSubtitleArtist(runs: JsonRecord[]): TrackArtist[] {
  const candidate = runs.find((run) => {
    const text = typeof run.text === 'string' ? run.text.trim() : '';
    if (!text || text === '•') return false;
    if (['video', 'song', 'episode'].includes(text.toLowerCase())) return false;
    if (/views|plays|monthly/i.test(text)) return false;
    return parseDurationMs(text) === undefined;
  });
  const name = trimmedString(candidate?.text);
  return name ? [{ id: null, name }] : [];
}

function firstText(runs: JsonRecord[]): string | undefined {
  return runs.map((run) => trimmedString(run.text)).find(Boolean);
}

/** The top result card of a search (`musicCardShelfRenderer`). */
function mapCardShelf(raw: unknown): SearchItem | null {
  const record = asRecord(raw);
  const card =
    asRecord(record?.musicCardShelfRenderer) ??
    (record?.title && (record.onTap || record.buttons) ? record : undefined);
  if (!card) return null;

  const titleRun = getRuns(card.title)[0];
  const title = getText(card.title);
  if (!title) return null;

  const browse = endpointFrom(card, titleRun, 'browseEndpoint', 'browseId');
  const watch = endpointFrom(card, titleRun, 'watchEndpoint', 'videoId');
  const pageType = getPageType(browse);
  const browseId = typeof browse?.browseId === 'string' ? browse.browseId : undefined;
  const subtitleRuns = getRuns(card.subtitle);
  const isArtist = pageType === 'MUSIC_PAGE_TYPE_ARTIST';
  const cover = opt('cover', coverFromThumbnail(card.thumbnail, isArtist));

  if (isArtist && browseId) return { type: 'artist', id: browseId, name: title, ...cover };
  if (pageType === 'MUSIC_PAGE_TYPE_ALBUM' && browseId) {
    const artists = runsToArtists(subtitleRuns, (type) => type === 'MUSIC_PAGE_TYPE_ARTIST');
    return { type: 'album', id: browseId, title, artists, ...opt('year', yearFromRuns(card.subtitle)), ...cover };
  }
  if (pageType === 'MUSIC_PAGE_TYPE_PLAYLIST' && browseId) {
    return { type: 'playlist', id: browseId, title, ...opt('author', firstText(subtitleRuns)), ...cover };
  }
  if (typeof watch?.videoId === 'string') {
    const linked = runsToArtists(subtitleRuns);
    const track = sanitizeTrackSnapshot({
      id: watch.videoId,
      title,
      artists: linked.length > 0 ? linked : plainSubtitleArtist(subtitleRuns),
      album: runsToAlbum(subtitleRuns),
      durationMs: durationFromRuns(subtitleRuns),
      ...cover,
      explicit: hasExplicitBadge(card),
    });
    return track ? { type: 'track', ...track } : null;
  }
  return null;
}

interface ListRow {
  renderer: JsonRecord;
  browseId: string;
  pageType: string | undefined;
  title: string;
  metadata: JsonRecord[];
}

function readListRow(raw: unknown): ListRow | null {
  const renderer = asRecord(asRecord(raw)?.musicResponsiveListItemRenderer);
  if (!renderer) return null;
  const endpoint = getBrowseEndpoint(renderer);
  const columnText = (index: number) =>
    asRecord(asRecord(asRecord(asArray(renderer.flexColumns)[index])?.musicResponsiveListItemFlexColumnRenderer)?.text);
  const title = getText(columnText(0));
  if (typeof endpoint?.browseId !== 'string' || !title) return null;
  return {
    renderer,
    browseId: endpoint.browseId,
    pageType: getPageType(endpoint),
    title,
    metadata: getRuns(columnText(1)),
  };
}

function mapListRow(row: ListRow): SearchItem | null {
  const isArtist = row.pageType === 'MUSIC_PAGE_TYPE_ARTIST';
  const cover = opt('cover', coverFromThumbnail(row.renderer.thumbnail, isArtist));
  if (isArtist) return { type: 'artist', id: row.browseId, name: row.title, ...cover };
  if (row.pageType === 'MUSIC_PAGE_TYPE_ALBUM') {
    const year = row.metadata
      .map((run) => (typeof run.text === 'string' && /^\d{4}$/.test(run.text) ? Number(run.text) : undefined))
      .find((value): value is number => value !== undefined);
    const artists = runsToArtists(row.metadata, (type) => type === 'MUSIC_PAGE_TYPE_ARTIST');
    return { type: 'album', id: row.browseId, title: row.title, artists, ...opt('year', year), ...cover };
  }
  if (row.pageType === 'MUSIC_PAGE_TYPE_PLAYLIST') {
    return {
      type: 'playlist',
      id: row.browseId,
      title: row.title,
      ...opt('author', firstText(row.metadata)),
      ...cover,
    };
  }
  return null;
}

/** One search hit: the top card, a track row, or an artist, album or playlist row. */
export function mapInnertubeSearchResult(raw: unknown): SearchItem | null {
  const card = mapCardShelf(raw);
  if (card) return card;
  const track = mapInnertubeTrack(raw);
  if (track) return { type: 'track', ...track };
  const row = readListRow(raw);
  return row ? mapListRow(row) : null;
}

function getSearchItems(response: unknown): unknown[] {
  const tabs = asArray(asRecord(asRecord(asRecord(response)?.contents)?.tabbedSearchResultsRenderer)?.tabs);
  const tabContent = asRecord(asRecord(asRecord(tabs[0])?.tabRenderer)?.content);
  const sections = asRecord(tabContent?.sectionListRenderer)?.contents;
  if (!Array.isArray(sections)) return [];
  return sections.flatMap((section) => {
    const record = asRecord(section);
    const cardShelf = asRecord(record?.musicCardShelfRenderer);
    if (cardShelf) return ([cardShelf] as unknown[]).concat(asArray(cardShelf.contents));
    const shelf = asRecord(record?.musicShelfRenderer);
    if (Array.isArray(shelf?.contents)) return shelf.contents;
    return asArray(asRecord(record?.itemSectionRenderer)?.contents);
  });
}

/** The hits of a `search` answer in page order, each entity once. */
export function mapSearchResponse(response: unknown): SearchItem[] {
  const results: SearchItem[] = [];
  const seen = new Set<string>();
  for (const item of getSearchItems(response)) {
    const mapped = mapInnertubeSearchResult(item);
    if (!mapped) continue;
    const key = `${mapped.type}:${mapped.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(mapped);
  }
  return results;
}
