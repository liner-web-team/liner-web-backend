import { asArray, asRecord, type JsonRecord } from '../json.js';

/** A linked artist of an InnerTube text run. */
export interface LinkedArtist {
  id: string;
  name: string;
}

/** The runs of an InnerTube text (`{ runs: [{ text, navigationEndpoint? }] }`). */
export function getRuns(value: unknown): JsonRecord[] {
  return asArray(asRecord(value)?.runs)
    .map(asRecord)
    .filter((run): run is JsonRecord => Boolean(run));
}

/** The plain text of an InnerTube text: its simpleText or its runs joined, trimmed. */
export function getText(value: unknown): string | undefined {
  const record = asRecord(value);
  if (typeof record?.simpleText === 'string' && record.simpleText.trim()) return record.simpleText.trim();
  const text = getRuns(value)
    .map((run) => run.text)
    .filter((part): part is string => typeof part === 'string')
    .join('')
    .trim();
  return text || undefined;
}

/** The browse endpoint a run or renderer navigates to. */
export function getBrowseEndpoint(value: unknown): JsonRecord | undefined {
  return asRecord(asRecord(asRecord(value)?.navigationEndpoint)?.browseEndpoint);
}

/** The page type of a browse endpoint (`MUSIC_PAGE_TYPE_ARTIST`, `…_ALBUM`, …). */
export function getPageType(endpoint: JsonRecord | undefined): string | undefined {
  const config = asRecord(asRecord(endpoint?.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig);
  return typeof config?.pageType === 'string' ? config.pageType : undefined;
}

/** The page type a run links to. */
export function runPageType(run: JsonRecord): string | undefined {
  return getPageType(getBrowseEndpoint(run));
}

function isArtistPage(pageType: string | undefined): boolean {
  return pageType === 'MUSIC_PAGE_TYPE_ARTIST' || pageType === 'MUSIC_PAGE_TYPE_USER_CHANNEL';
}

/** The runs that link to an artist (or a channel) page, as artists. */
export function runsToArtists(
  runs: JsonRecord[],
  accept: (pageType: string | undefined) => boolean = isArtistPage,
): LinkedArtist[] {
  return runs.flatMap((run) => {
    const endpoint = getBrowseEndpoint(run);
    const name = typeof run.text === 'string' ? run.text.trim() : '';
    return accept(getPageType(endpoint)) && typeof endpoint?.browseId === 'string' && name
      ? [{ id: endpoint.browseId, name }]
      : [];
  });
}

/** The first run that links to an album page, as the track's album. */
export function runsToAlbum(runs: JsonRecord[]): { id: string; title: string } | undefined {
  const albumRun = runs.find((run) => runPageType(run) === 'MUSIC_PAGE_TYPE_ALBUM');
  const endpoint = albumRun ? getBrowseEndpoint(albumRun) : undefined;
  return typeof endpoint?.browseId === 'string' && typeof albumRun?.text === 'string'
    ? { id: endpoint.browseId, title: albumRun.text }
    : undefined;
}

/** The first run that is a four digit year. */
export function yearFromRuns(value: unknown): number | undefined {
  return getRuns(value)
    .map((run) => (typeof run.text === 'string' && /^\d{4}$/.test(run.text) ? Number(run.text) : undefined))
    .find((year): year is number => year !== undefined);
}
