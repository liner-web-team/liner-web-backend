import type { Track } from '../../../platform/shared/index.js';
import { artistsMatch } from './artists.js';
import { parseArtistAndTitle, TITLE_DELIMITER, uploadMetadata } from './artist-title.js';
import { cleanBaseTitle, stripJunk } from './junk.js';
import { normalizeTrackString, toPhoneticLatin } from './phonetic.js';
import { tokenSetRatio, tokenSortRatio } from './similarity.js';
import { compareVersionTags, getVersionTags } from './version-tags.js';

// past this difference two recordings are never the same
const DISQUALIFY_DELTA_MS = 15_000;
const ARTIST_CONFIRMED_DELTA_MS = 10_000;
const ARTISTLESS_DELTA_MS = 2_000;

/** A track prepared once for comparing it to many candidates. */
export interface RecordingProfile {
  title: string;
  metaArtist: string;
  baseTitle: string;
  fullClean: string;
  versionTags: Set<string>;
  artists: string[];
  primaryArtist: string;
  hasTwoParts: boolean;
  part0Clean: string;
  part1Clean: string;
  durationMs?: number;
}

/** The {@link RecordingProfile} of a track; `extraArtists` are names known besides its credits (a publisher's artist). */
export function recordingProfile(track: Track, extraArtists: string[] = []): RecordingProfile {
  const sourceArtists = [...track.artists.map((artist) => artist.name), ...extraArtists];
  const meta = uploadMetadata(track.title, sourceArtists[0]);
  const parsed = parseArtistAndTitle(track.title);
  const artists = [...sourceArtists];
  if (meta.artist && !artists.some((artist) => artistsMatch(artist, meta.artist))) artists.push(meta.artist);
  const titleParts = stripJunk(track.title).split(TITLE_DELIMITER);
  const hasTwoParts = titleParts.length === 2 && titleParts[0]!.trim().length >= 2 && titleParts[1]!.trim().length >= 1;
  return {
    title: track.title,
    metaArtist: meta.artist,
    baseTitle: cleanBaseTitle(parsed.title || track.title),
    fullClean: cleanBaseTitle(track.title),
    versionTags: meta.versionTags,
    artists,
    primaryArtist: artists[0] ?? '',
    hasTwoParts,
    part0Clean: hasTwoParts ? cleanBaseTitle(titleParts[0]!) : '',
    part1Clean: hasTwoParts ? cleanBaseTitle(titleParts[1]!) : '',
    ...(track.durationMs === null ? {} : { durationMs: track.durationMs }),
  };
}

function bestRatio(left: string, right: string): number {
  return Math.max(tokenSortRatio(left, right), tokenSetRatio(left, right));
}

function isNearSubstring(left: string, right: string): boolean {
  const minLength = Math.min(left.length, right.length);
  const maxLength = Math.max(left.length, right.length);
  return minLength >= 4 && minLength / maxLength >= 0.7 && (left.includes(right) || right.includes(left));
}

function titleRatio(profile: RecordingProfile, candidateBaseTitle: string, candidateFullClean: string): number {
  let ratio = Math.max(
    bestRatio(profile.baseTitle, candidateBaseTitle),
    bestRatio(profile.fullClean, candidateFullClean),
    bestRatio(profile.baseTitle, candidateFullClean),
    bestRatio(profile.fullClean, candidateBaseTitle),
  );
  if (
    isNearSubstring(profile.baseTitle, candidateBaseTitle) ||
    isNearSubstring(profile.fullClean, candidateFullClean)
  ) {
    ratio = Math.max(ratio, 92);
  }
  return Math.max(ratio, bestRatio(toPhoneticLatin(profile.baseTitle), toPhoneticLatin(candidateBaseTitle)));
}

// `Title - Artist` uploads: the parts the other way round
function invertedMatch(
  profile: RecordingProfile,
  candidateBaseTitle: string,
  candidateArtists: string[],
): number | undefined {
  if (!profile.hasTwoParts) return undefined;
  const ratio = bestRatio(profile.part0Clean, candidateBaseTitle);
  const artistRatio = Math.max(
    ...candidateArtists.map((artist) => bestRatio(profile.part1Clean, cleanBaseTitle(artist))),
    0,
  );
  return ratio >= 85 && artistRatio >= 85 ? ratio : undefined;
}

function artistScore(profile: RecordingProfile, candidateArtists: string[], primaryCandidateArtist: string): boolean {
  const direct =
    artistsMatch(profile.primaryArtist, primaryCandidateArtist) ||
    (profile.metaArtist ? candidateArtists.some((artist) => artistsMatch(profile.metaArtist, artist)) : false) ||
    profile.artists.some((sourceArtist) => candidateArtists.some((artist) => artistsMatch(sourceArtist, artist)));
  const phoneticTitle = toPhoneticLatin(profile.title);
  const inTitle = candidateArtists.some((artist) => {
    const normalized = normalizeTrackString(artist);
    return (
      normalized.length >= 3 &&
      (profile.fullClean.includes(normalized) || phoneticTitle.includes(toPhoneticLatin(artist)))
    );
  });
  if (direct || inTitle) return true;

  let bestArtistRatio = 0;
  for (const sourceArtist of profile.artists) {
    for (const candidateArtist of candidateArtists) {
      const ratio = Math.max(
        tokenSortRatio(sourceArtist, candidateArtist),
        tokenSetRatio(sourceArtist, candidateArtist),
      );
      const phonetic = tokenSortRatio(toPhoneticLatin(sourceArtist), toPhoneticLatin(candidateArtist));
      bestArtistRatio = Math.max(bestArtistRatio, ratio, phonetic);
    }
  }
  return bestArtistRatio >= 85;
}

/**
 * True when `candidate` is the same recording as the profiled track: the same version, a close
 * title and the same artist within 10 s, or without a matching artist a near equal title within 2 s.
 */
export function isSameRecording(profile: RecordingProfile, candidate: Track): boolean {
  const parsed = parseArtistAndTitle(candidate.title);
  const candidateBaseTitle = cleanBaseTitle(parsed.title || candidate.title);
  const versions = compareVersionTags(profile.versionTags, getVersionTags(candidate.title));
  const candidateArtists = candidate.artists.map((artist) => artist.name);
  const parsedArtist = parsed.artist;
  if (parsedArtist && !candidateArtists.some((artist) => artistsMatch(artist, parsedArtist))) {
    candidateArtists.push(parsedArtist);
  }

  let bestTitleRatio = titleRatio(profile, candidateBaseTitle, cleanBaseTitle(candidate.title));
  let artistExact = artistScore(profile, candidateArtists, candidateArtists[0] ?? '');
  const inverted = invertedMatch(profile, candidateBaseTitle, candidateArtists);
  if (inverted !== undefined) {
    bestTitleRatio = Math.max(bestTitleRatio, inverted);
    artistExact = true;
  }

  const delta =
    profile.durationMs && candidate.durationMs ? Math.abs(profile.durationMs - candidate.durationMs) : undefined;
  if ((delta !== undefined && delta > DISQUALIFY_DELTA_MS) || !versions.matches) return false;
  if (delta === undefined) return artistExact && bestTitleRatio >= 90;
  if (artistExact && bestTitleRatio >= 85) return delta <= ARTIST_CONFIRMED_DELTA_MS;
  return bestTitleRatio >= 92 && candidateBaseTitle.length >= 4 && delta <= ARTISTLESS_DELTA_MS;
}
