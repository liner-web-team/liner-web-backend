import { stripJunk } from './junk.js';
import { getVersionTags } from './version-tags.js';

/** The separator between artist and title in an upload's title (`Artist - Title`). */
export const TITLE_DELIMITER = /\s*[-–—:|~]\s*/;

/** `Artist - Title` (or `Label - Artist - Title`) split; only `title` when the title names no artist. */
export function parseArtistAndTitle(rawTitle: string): { artist?: string; title: string } {
  const cleaned = stripJunk(rawTitle);
  const parts = cleaned.split(TITLE_DELIMITER);
  if (parts.length >= 3 && parts[1]!.trim().length >= 2 && parts[2]!.trim().length >= 1) {
    return { artist: parts[1]!.trim(), title: parts.slice(2).join(' - ').trim() };
  }
  if (
    parts.length === 2 &&
    parts[0]!.trim().length >= 2 &&
    parts[1]!.trim().length >= 1 &&
    /[^\p{N}\s]/u.test(parts[0]!)
  ) {
    return { artist: parts[0]!.trim(), title: parts[1]!.trim() };
  }
  return { title: cleaned };
}

/** What an upload's title says about itself: its artist (else the uploader) and version tags. */
interface UploadMetadata {
  artist: string;
  versionTags: Set<string>;
}

/** The {@link UploadMetadata} of an upload's raw title. */
export function uploadMetadata(rawTitle: string, uploaderArtist?: string): UploadMetadata {
  const parsed = parseArtistAndTitle(rawTitle);
  return {
    artist: (parsed.artist || uploaderArtist || '').trim(),
    versionTags: getVersionTags(rawTitle),
  };
}
