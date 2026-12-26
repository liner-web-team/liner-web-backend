import type { Cover } from '../../../platform/shared/index.js';
import { isAllowedArtworkUrl } from '../../../platform/tracks/track-snapshot.js';
import { asArray, asRecord } from '../json.js';

const ARTWORK_HOST = /(?:[a-zA-Z0-9_-]+\.googleusercontent\.com|yt3\.ggpht\.com)/i;

interface ThumbnailEntry {
  url: string;
  width: number;
  height: number;
}

function isSquareArtwork(entry: ThumbnailEntry): boolean {
  if (entry.width > 0 && entry.height > 0) return entry.width === entry.height || ARTWORK_HOST.test(entry.url);
  return ARTWORK_HOST.test(entry.url);
}

// googleusercontent artwork resized to `size` px square (`0`: the original size)
function toSquareArtworkUrl(url: string, size = 512): string {
  if (!ARTWORK_HOST.test(url)) return url;
  const suffix = size === 0 ? '=s0' : `=w${size}-h${size}-l90-rj`;
  if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+(?:-[a-zA-Z0-9_-]+)*/, suffix);
  if (/=s\d+/.test(url)) return url.replace(/=s\d+(?:-[a-zA-Z0-9_-]+)*/, suffix);
  return `${url}${suffix}`;
}

function readEntries(thumbnail: unknown): ThumbnailEntry[] {
  const record = asRecord(thumbnail);
  const inner = asRecord(asRecord(record?.musicThumbnailRenderer)?.thumbnail) ?? record;
  return asArray(inner?.thumbnails)
    .map(asRecord)
    .flatMap((entry) =>
      entry && typeof entry.url === 'string'
        ? [
            {
              url: entry.url,
              width: typeof entry.width === 'number' ? entry.width : 0,
              height: typeof entry.height === 'number' ? entry.height : 0,
            },
          ]
        : [],
    );
}

function largestFirst(a: ThumbnailEntry, b: ThumbnailEntry): number {
  return Math.max(b.width, b.height) - Math.max(a.width, a.height);
}

function cover(url: string, width: number, height: number): Cover | undefined {
  if (!isAllowedArtworkUrl(url)) return undefined;
  return { url, width: width >= 1 ? width : null, height: height >= 1 ? height : null };
}

/**
 * The best artwork of an InnerTube thumbnail: square artwork at 512 px (artists at the original
 * size), else the largest frame. Undefined when there is none on the known image cdns.
 */
export function coverFromThumbnail(thumbnail: unknown, isArtist = false): Cover | undefined {
  const entries = readEntries(thumbnail);
  const square = entries.filter(isSquareArtwork).sort(largestFirst)[0];
  if (square) {
    const size = isArtist ? 0 : 512;
    const dimension = size === 0 ? Math.max(square.width, 1024) : size;
    return cover(toSquareArtworkUrl(square.url, size), dimension, dimension);
  }
  const fallback = entries.sort(largestFirst)[0];
  if (!fallback) return undefined;
  const url = isArtist && ARTWORK_HOST.test(fallback.url) ? toSquareArtworkUrl(fallback.url, 0) : fallback.url;
  return cover(url, fallback.width, fallback.height);
}

/** The 480x360 frame youtube has for every video. */
export function videoThumbnailCover(videoId: string): Cover {
  return { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, width: 480, height: 360 };
}
