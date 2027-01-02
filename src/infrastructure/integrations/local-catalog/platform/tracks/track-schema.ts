import { Type, type Static } from '@sinclair/typebox';
import { TRACK_ID_PATTERN } from './track-id.js';

/** A track id liner stores: a bare youtube video id or `sc:<soundcloud track id>`. */
export const TrackId = Type.String({
  pattern: TRACK_ID_PATTERN,
  description: 'youtube video id or sc:<soundcloud id>',
});

/** Artwork of a track. Only https urls on the known image cdns pass the sanitizer. */
export const Cover = Type.Object({
  url: Type.String(),
  width: Type.Union([Type.Integer({ minimum: 1 }), Type.Null()]),
  height: Type.Union([Type.Integer({ minimum: 1 }), Type.Null()]),
});
/** Artwork of a track. */
export type Cover = Static<typeof Cover>;

/** One credited artist; `id` is null when the source gave no artist id. */
const TrackArtist = Type.Object({
  id: Type.Union([Type.String(), Type.Null()]),
  name: Type.String({ minLength: 1 }),
});

/** The album of a track, only when both its id and title are known. */
const TrackAlbum = Type.Object({
  id: Type.String(),
  title: Type.String(),
});

/**
 * What a catalog row plays when it is not the plain song: an official music video in place of
 * the audio track, or a track youtube music plays only to premium accounts.
 */
const AudioVariant = Type.Union([Type.Literal('music-video'), Type.Literal('premium-only')]);

/**
 * The track object on the wire, in requests and in answers, and in every jsonb snapshot column.
 * Whatever is unknown is null or left out, never made up: no `Unknown Track`, no `durationMs: 0`.
 * Built by `sanitizeTrackSnapshot` (platform/tracks/track-snapshot.ts) on write and on read.
 */
export const Track = Type.Object({
  id: TrackId,
  title: Type.String({ minLength: 1 }),
  artists: Type.Array(TrackArtist, { minItems: 1 }),
  durationMs: Type.Union([Type.Integer({ minimum: 1 }), Type.Null()]),
  album: Type.Optional(TrackAlbum),
  cover: Type.Optional(Cover),
  explicit: Type.Optional(Type.Boolean()),
  audioVariant: Type.Optional(AudioVariant),
});
/** The track object on the wire. */
export type Track = Static<typeof Track>;
