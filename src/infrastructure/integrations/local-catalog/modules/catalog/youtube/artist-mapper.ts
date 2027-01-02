import type { ArtistAlbum, ArtistDetails, ArtistSingle } from '../catalog.schemas.js';
import { asArray, asRecord, findFirst, opt, walkRecords, type JsonRecord } from '../json.js';
import { mapInnertubeBrowseTracks, microformatCover } from './collection-mapper.js';
import { isVerifiedArtist, parseAudienceCount } from './monthly-listeners.js';
import { getPageType, getRuns, getText, yearFromRuns } from './runs.js';
import { coverFromThumbnail } from './thumbnail.js';
import { hasExplicitBadge } from './track-mapper.js';

const LISTENERS_PATTERN =
  /[\d.,]+[KMBkmb]?\s*(?:monthly (?:audience|listeners)|слушателей за месяц|слухачів за місяць)/i;

function artistHeader(body: unknown): JsonRecord | undefined {
  return (
    findFirst(body, 'musicImmersiveHeaderRenderer') ??
    findFirst(body, 'musicVisualHeaderRenderer') ??
    findFirst(body, 'musicHeaderRenderer') ??
    findFirst(body, 'musicResponsiveHeaderRenderer')
  );
}

function parseMonthlyListeners(header: JsonRecord | undefined): string | undefined {
  if (!header) return undefined;
  const direct = getText(header.monthlyListenerCount);
  if (direct) return direct;
  const label = asRecord(asRecord(asRecord(header.monthlyListenerCount)?.accessibility)?.accessibilityData)?.label;
  if (typeof label === 'string' && label.trim()) return label.trim();
  return (
    getText(header.subtitle)?.match(LISTENERS_PATTERN)?.[0] ??
    getText(header.secondSubtitle)?.match(LISTENERS_PATTERN)?.[0]
  );
}

function parseSubscribers(header: JsonRecord | undefined): number | undefined {
  const button = asRecord(asRecord(header?.subscriptionButton)?.subscribeButtonRenderer);
  return parseAudienceCount(getText(button?.subscriberCountText));
}

function mapReleaseItem(raw: unknown): ArtistAlbum | null {
  const item = asRecord(asRecord(raw)?.musicTwoRowItemRenderer);
  const titleRun = getRuns(item?.title)[0];
  const endpoint =
    asRecord(asRecord(titleRun?.navigationEndpoint)?.browseEndpoint) ??
    asRecord(asRecord(item?.navigationEndpoint)?.browseEndpoint);
  const title = getText(item?.title);
  if (getPageType(endpoint) !== 'MUSIC_PAGE_TYPE_ALBUM' || typeof endpoint?.browseId !== 'string' || !title) {
    return null;
  }
  return {
    id: endpoint.browseId,
    title,
    ...opt('year', yearFromRuns(item?.subtitle)),
    ...opt('cover', coverFromThumbnail(item?.thumbnailRenderer)),
    explicit: hasExplicitBadge(item),
  };
}

function releaseTypeOf(raw: unknown): ArtistSingle['releaseType'] {
  const item = asRecord(asRecord(raw)?.musicTwoRowItemRenderer);
  const first = getRuns(item?.subtitle)[0]?.text;
  return typeof first === 'string' && first.trim().toLowerCase() === 'ep' ? 'ep' : 'single';
}

function mapArtistReleases(body: unknown): Pick<ArtistDetails, 'albums' | 'singles'> {
  const albums: ArtistAlbum[] = [];
  const singles: ArtistSingle[] = [];
  const seen = new Set<string>();
  walkRecords(body, (record) => {
    const carousel = asRecord(record.musicCarouselShelfRenderer);
    if (!carousel) return false;
    const header = asRecord(asRecord(carousel.header)?.musicCarouselShelfBasicHeaderRenderer);
    const shelfTitle = getText(header?.title)?.toLowerCase();
    if (shelfTitle !== 'albums' && shelfTitle !== 'singles & eps') return true;
    for (const raw of asArray(carousel.contents)) {
      const release = mapReleaseItem(raw);
      if (!release || seen.has(release.id)) continue;
      seen.add(release.id);
      if (shelfTitle === 'albums') albums.push(release);
      else singles.push({ ...release, releaseType: releaseTypeOf(raw) });
    }
    return true;
  });
  return { albums, singles };
}

/**
 * An artist page (`browse` of `UC…`): header, subscribers (`followers`), the description as
 * `bio`, the songs shelf and the album and single carousels. Null without a name.
 */
export function mapInnertubeArtistDetails(id: string, body: unknown): ArtistDetails | null {
  const header = artistHeader(body);
  const name = getText(header?.title);
  if (!name) return null;
  const monthlyListeners = parseMonthlyListeners(header);
  return {
    type: 'artist',
    id,
    name,
    ...opt('cover', microformatCover(body, true) ?? coverFromThumbnail(header?.thumbnail, true)),
    ...opt('monthlyListeners', monthlyListeners),
    ...opt('followers', parseSubscribers(header)),
    ...opt('bio', getText(header?.description)),
    verified: isVerifiedArtist(monthlyListeners),
    tracks: mapInnertubeBrowseTracks(body, [{ id, name }]),
    ...mapArtistReleases(body),
  };
}

/** The browse request of the artist's full songs list (the songs shelf's title link). */
export function getArtistTopSongsBrowse(body: unknown): { browseId: string; params?: string } | undefined {
  let found: { browseId: string; params?: string } | undefined;
  walkRecords(body, (record) => {
    if (found) return true;
    const shelf = asRecord(record.musicShelfRenderer);
    if (!shelf) return false;
    const titleRun = getRuns(shelf.title)[0];
    const endpoint =
      asRecord(asRecord(titleRun?.navigationEndpoint)?.browseEndpoint) ??
      asRecord(asRecord(shelf.bottomEndpoint)?.browseEndpoint);
    if (typeof endpoint?.browseId !== 'string') return false;
    found = {
      browseId: endpoint.browseId,
      ...opt('params', typeof endpoint.params === 'string' ? endpoint.params : undefined),
    };
    return true;
  });
  return found;
}
