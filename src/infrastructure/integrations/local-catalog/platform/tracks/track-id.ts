/**
 * The only track ids liner stores: a bare youtube video id or `sc:<soundcloud track id>`.
 * Anything else (yt:, spotify:, local:, album ids) is refused at the route schema.
 */
export const TRACK_ID_PATTERN = '^(?:[A-Za-z0-9_-]{11}|sc:[1-9][0-9]{0,19})$';

const TRACK_ID = new RegExp(TRACK_ID_PATTERN);

/** True for a track id liner stores (see {@link TRACK_ID_PATTERN}). */
export function isTrackId(value: unknown): value is string {
  return typeof value === 'string' && TRACK_ID.test(value);
}
