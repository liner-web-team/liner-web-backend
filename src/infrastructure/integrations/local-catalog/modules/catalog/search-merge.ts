import type { Track } from '../../platform/shared/index.js';
import type { SearchItem } from './catalog.schemas.js';
import { artistsMatch } from './matching/artists.js';
import { parseArtistAndTitle } from './matching/artist-title.js';
import { cleanSearchTitle } from './matching/junk.js';
import { isSameRecording, recordingProfile } from './matching/same-recording.js';
import { getVersionTags } from './matching/version-tags.js';
import type { SoundCloudSearchHit } from './soundcloud/soundcloud-catalog.js';
import { getQueryTokens, isJunkVideo, matchesQueryWell, normalizeSearchText } from './youtube/search-ranking.js';
import type { TrackHit } from './youtube/search.js';

interface ScoredTrack {
  track: TrackHit;
  score: number;
}

const RANK_DECAY = 5;
const COVERAGE_WEIGHT = 0.55;
const PRECISION_WEIGHT = 0.25;
const POSITION_WEIGHT = 0.2;
const JUNK_FACTOR = 0.5;
const UNASKED_VERSION_FACTOR = 0.7;
const ORIGINAL_UPLOAD_FACTOR = 1.15;
const POPULARITY_WEIGHT = 0.01;
const CROSS_PLATFORM_BONUS = 0.1;
const BRACKETED = /[([{][^)\]}]*[)\]}]/g;
const NON_WORD = /[^\p{L}\p{N}\s]/gu;

function artistNames(track: Track): string[] {
  return track.artists.map((artist) => artist.name);
}

function titleTokens(title: string): string[] {
  const base = cleanSearchTitle(parseArtistAndTitle(title).title).replace(BRACKETED, ' ').replace(NON_WORD, ' ');
  return getQueryTokens(base).filter((token) => token.length > 1);
}

function share(tokens: string[], haystack: string, empty: number): number {
  if (tokens.length === 0) return empty;
  return tokens.filter((token) => haystack.includes(token)).length / tokens.length;
}

// how well a hit answers the query: query coverage, title precision, rank; junk and unasked versions lose
function searchRelevance(query: string, track: Track, rank: number): number {
  const haystack = normalizeSearchText(`${track.title} ${artistNames(track).join(' ')}`);
  const coverage = share(getQueryTokens(query), haystack, 1);
  const precision = share(titleTokens(track.title), normalizeSearchText(query), 0);
  const position = 1 / (1 + rank / RANK_DECAY);
  const score = COVERAGE_WEIGHT * coverage + PRECISION_WEIGHT * precision + POSITION_WEIGHT * position;
  const junk = isJunkVideo(track.title, query) ? JUNK_FACTOR : 1;
  const asked = getVersionTags(query);
  const unaskedVersion = [...getVersionTags(track.title)].some((tag) => !asked.has(tag));
  return score * junk * (unaskedVersion ? UNASKED_VERSION_FACTOR : 1);
}

// the artist's own upload (uploader is who the title and the label name) over a reupload
function soundCloudHitScore(query: string, hit: SoundCloudSearchHit, rank: number): number {
  const claimedArtists = [hit.publisherArtist, parseArtistAndTitle(hit.track.title).artist].filter(
    (name): name is string => Boolean(name),
  );
  const original = claimedArtists.every((name) => artistsMatch(name, hit.uploader));
  return (
    searchRelevance(query, hit.track, rank) * (original ? ORIGINAL_UPLOAD_FACTOR : 1) +
    POPULARITY_WEIGHT * Math.log10(hit.plays + 1)
  );
}

function uniqueSoundCloud(query: string, youtube: ScoredTrack[], soundcloud: SoundCloudSearchHit[]): ScoredTrack[] {
  const kept: ScoredTrack[] = [];
  const candidates = soundcloud
    .filter(
      (hit) => matchesQueryWell(query, hit.track.title, artistNames(hit.track)) && !isJunkVideo(hit.track.title, query),
    )
    .map((hit, rank) => ({
      hit,
      score: soundCloudHitScore(query, hit, rank),
    }))
    .sort((left, right) => right.score - left.score);
  for (const { hit, score } of candidates) {
    const profile = recordingProfile(hit.track, hit.publisherArtist ? [hit.publisherArtist] : []);
    // youtube has it: no second copy, the youtube hit ranks a little higher instead
    const twin = youtube.find((scored) => isSameRecording(profile, scored.track));
    if (twin) {
      twin.score += CROSS_PLATFORM_BONUS;
      continue;
    }
    if (kept.some((scored) => isSameRecording(profile, scored.track))) continue;
    kept.push({ track: { type: 'track', ...hit.track }, score });
  }
  return kept;
}

function interleave(youtube: ScoredTrack[], soundcloud: ScoredTrack[]): TrackHit[] {
  const merged: TrackHit[] = [];
  let left = 0;
  let right = 0;
  while (left < youtube.length || right < soundcloud.length) {
    const takeYoutube =
      right >= soundcloud.length || (left < youtube.length && youtube[left]!.score >= soundcloud[right]!.score);
    merged.push(takeYoutube ? youtube[left++]!.track : soundcloud[right++]!.track);
  }
  return merged;
}

// the merged tracks take the slots of the youtube tracks; artists, albums and playlists keep their place
function placeTracks(primary: SearchItem[], tracks: TrackHit[]): SearchItem[] {
  const trackSlots = primary.filter((item) => item.type === 'track').length;
  if (trackSlots === 0) {
    const anchor = Math.min(1, primary.length);
    return [...primary.slice(0, anchor), ...tracks, ...primary.slice(anchor)];
  }
  const queue = [...tracks];
  let seenSlots = 0;
  return primary.flatMap((item): SearchItem[] => {
    if (item.type !== 'track') return [item];
    seenSlots += 1;
    const next = queue.shift() ?? item;
    return seenSlots === trackSlots ? [next, ...queue.splice(0)] : [next];
  });
}

/**
 * Youtube music hits with the soundcloud tracks youtube does not have (the desktop's merge):
 * soundcloud hits that match the query, minus the ones that are the same recording as a youtube
 * hit or as a better soundcloud upload, interleaved with the youtube tracks by relevance.
 */
export function mergeSoundCloudTracks(
  query: string,
  primary: SearchItem[],
  soundcloud: SoundCloudSearchHit[],
): SearchItem[] {
  if (soundcloud.length === 0) return primary;
  const youtube = primary
    .filter((item): item is TrackHit => item.type === 'track')
    .map((track, rank) => ({ track, score: searchRelevance(query, track, rank) }));
  const extra = uniqueSoundCloud(query, youtube, soundcloud);
  if (extra.length === 0) return primary;
  return placeTracks(primary, interleave(youtube, extra));
}
