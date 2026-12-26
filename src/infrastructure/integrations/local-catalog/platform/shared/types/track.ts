/** Where a track id points. */
type TrackSource = 'youtube' | 'soundcloud' | 'unknown';

/** A track id taken apart by {@link detectTrackSource}. */
interface ParsedTrackId {
  source: TrackSource;
  rawId: string;
  /** the id at the source, without `yt:` / `sc:` / `soundcloud:track:` */
  cleanId: string;
  /** true when a prefix named the source, false when it was guessed from the shape */
  isExplicit: boolean;
}

/**
 * Tells which service a track id belongs to: `yt:` / `sc:` / `soundcloud:` prefixes, else
 * digits only are soundcloud and 11 url-safe chars youtube. Also reads the prefixed ids old
 * clients sent, which the route schemas no longer accept.
 */
export function detectTrackSource(trackId: string): ParsedTrackId {
  const trimmed = (trackId || '').trim();

  if (trimmed.startsWith('yt:')) {
    return { source: 'youtube', rawId: trimmed, cleanId: trimmed.slice(3), isExplicit: true };
  }
  if (trimmed.startsWith('sc:')) {
    return { source: 'soundcloud', rawId: trimmed, cleanId: trimmed.slice(3), isExplicit: true };
  }
  if (trimmed.startsWith('soundcloud:')) {
    return {
      source: 'soundcloud',
      rawId: trimmed,
      cleanId: trimmed.replace(/^soundcloud:(?:track:)?/, ''),
      isExplicit: true,
    };
  }
  if (/^\d+$/.test(trimmed)) {
    return { source: 'soundcloud', rawId: trimmed, cleanId: trimmed, isExplicit: false };
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return { source: 'youtube', rawId: trimmed, cleanId: trimmed, isExplicit: false };
  }
  return { source: 'unknown', rawId: trimmed, cleanId: trimmed, isExplicit: false };
}
