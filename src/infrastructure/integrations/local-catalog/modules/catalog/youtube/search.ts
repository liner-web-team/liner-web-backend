import type { SearchItem, SearchType } from '../catalog.schemas.js';
import { postInnertube, type Upstream } from './innertube-client.js';
import { mapSearchResponse } from './search-mapper.js';
import { isJunkVideo, matchesQueryWell } from './search-ranking.js';

type SearchFilter = Exclude<SearchType, 'all'> | 'video';

/** A track hit of a search. */
export type TrackHit = Extract<SearchItem, { type: 'track' }>;

const SEARCH_PARAMS: Record<SearchFilter, string> = {
  track: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
  video: 'EgWKAQIQAWoKEAkQBRAKEAMQBA%3D%3D',
  artist: 'EgWKAQIgAWoKEAkQBRAKEAMQBA%3D%3D',
  album: 'EgWKAQIYAWoKEAkQBRAKEAMQBA%3D%3D',
  playlist: 'EgWKAQIoAWoKEAkQBRAKEAMQBA%3D%3D',
};

async function searchRaw(upstream: Upstream, query: string, filter?: SearchFilter): Promise<SearchItem[]> {
  const body = await postInnertube(upstream, 'search', { query, ...(filter ? { params: SEARCH_PARAMS[filter] } : {}) });
  return mapSearchResponse(body);
}

function onlyTracks(results: SearchItem[]): TrackHit[] {
  return results.filter((item): item is TrackHit => item.type === 'track');
}

function settledOrEmpty(result: PromiseSettledResult<SearchItem[]>): SearchItem[] {
  return result.status === 'fulfilled' ? result.value : [];
}

function throwIfAllFailed(results: PromiseSettledResult<SearchItem[]>[]): void {
  const firstFailure = results.find((result) => result.status === 'rejected');
  if (firstFailure && results.every((result) => result.status === 'rejected')) throw firstFailure.reason;
}

function matches(query: string, track: TrackHit): boolean {
  return matchesQueryWell(
    query,
    track.title,
    track.artists.map((artist) => artist.name),
  );
}

function createCollector(enrichment: Map<string, TrackHit>) {
  const results: SearchItem[] = [];
  const seen = new Set<string>();
  const add = (item: SearchItem) => {
    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (item.type !== 'track') {
      results.push(item);
      return;
    }
    // the songs and videos tabs know durations the mixed tab leaves out
    const detailed = enrichment.get(item.id);
    results.push(detailed?.durationMs && !item.durationMs ? { ...item, ...detailed } : item);
  };
  return { results, add };
}

async function searchTracksAndMixed(upstream: Upstream, query: string, includeMixed: boolean): Promise<SearchItem[]> {
  const settled = await Promise.allSettled([
    searchRaw(upstream, query),
    searchRaw(upstream, query, 'track'),
    searchRaw(upstream, query, 'video'),
  ]);
  throwIfAllFailed(settled);
  const mixed = settledOrEmpty(settled[0]!);
  const tracks = onlyTracks(settledOrEmpty(settled[1]!));
  const videos = onlyTracks(settledOrEmpty(settled[2]!));
  const enrichment = new Map([...tracks, ...videos].map((track) => [track.id, track] as const));
  const qualifiedVideos = videos.filter((video) => !isJunkVideo(video.title, query) && matches(query, video));
  const { results, add } = createCollector(enrichment);
  const topResult = mixed[0];

  if (includeMixed && topResult && topResult.type !== 'track') add(topResult);
  tracks.filter((track) => matches(query, track)).forEach(add);
  if (includeMixed) {
    mixed.forEach(add);
  } else if (topResult?.type === 'track' && matches(query, topResult) && !isJunkVideo(topResult.title, query)) {
    add(topResult);
  }
  qualifiedVideos.forEach(add);
  tracks.filter((track) => !matches(query, track)).forEach(add);
  return results;
}

async function searchTyped(
  upstream: Upstream,
  query: string,
  type: Exclude<SearchType, 'all' | 'track'>,
): Promise<SearchItem[]> {
  const settled = await Promise.allSettled([searchRaw(upstream, query), searchRaw(upstream, query, type)]);
  throwIfAllFailed(settled);
  const mixed = settledOrEmpty(settled[0]!);
  const typed = settledOrEmpty(settled[1]!).filter((item) => item.type === type);
  const { results, add } = createCollector(new Map());
  if (mixed[0]?.type === type) add(mixed[0]);
  typed.forEach(add);
  return results;
}

/**
 * A youtube music search ranked like the desktop's: for tracks the songs tab, the mixed tab and
 * the videos tab merged (studio tracks that match the query first, junk uploads left out);
 * for one kind the top result of the mixed tab and then that kind's tab.
 * @throws InnertubeError when every request failed
 */
export function searchYoutube(upstream: Upstream, query: string, type: SearchType): Promise<SearchItem[]> {
  if (type === 'all') return searchTracksAndMixed(upstream, query, true);
  if (type === 'track') return searchTracksAndMixed(upstream, query, false);
  return searchTyped(upstream, query, type);
}
