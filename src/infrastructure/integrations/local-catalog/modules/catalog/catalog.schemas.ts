import { Type, type Static } from '@sinclair/typebox';
import { Cover, Items, Nullable, Track, TrackId } from '../../platform/http/schemas.js';

// youtube music and soundcloud answers mapped into these shapes (modules/catalog/youtube,
// modules/catalog/soundcloud): tracks are the one api Track, artwork the api Cover

/** Search kinds the catalog knows; `all` mixes them. */
const SearchType = Type.Union([
  Type.Literal('all'),
  Type.Literal('track'),
  Type.Literal('artist'),
  Type.Literal('album'),
  Type.Literal('playlist'),
]);

/** A search kind. */
export type SearchType = Static<typeof SearchType>;

/** Query of `GET /v1/catalog/search`. */
export const SearchQuery = Type.Object({
  q: Type.String({ minLength: 1, maxLength: 300, pattern: '\\S' }),
  type: Type.Optional(SearchType),
});
/** Query of `GET /v1/catalog/search`. */
export type SearchQuery = Static<typeof SearchQuery>;

/**
 * `:id` of an artist (youtube channel id, `sc_user_<n>`), an album (`MPREb_…`, its `OLAK5uy_…`
 * playlist id, `sc_playlist_<n>`) or a playlist (youtube playlist id, `sc_playlist_<n>`).
 */
export const CatalogIdParams = Type.Object({ id: Type.String({ pattern: '^[A-Za-z0-9_-]{2,128}$' }) });

/** `:id` of a catalog track: a youtube video id or `sc:<n>`. */
export const CatalogTrackParams = Type.Object({ id: TrackId });

/** A credited artist of an album; `id` is null when the catalog gave none. */
const CreditedArtist = Type.Object({ id: Nullable(Type.String()), name: Type.String() });

/** A track hit of a search. */
const SearchTrack = Type.Composite([Type.Object({ type: Type.Literal('track') }), Track]);

/** An artist hit of a search. */
const SearchArtist = Type.Object({
  type: Type.Literal('artist'),
  id: Type.String(),
  name: Type.String(),
  cover: Type.Optional(Cover),
});

/** An album hit of a search. */
const SearchAlbum = Type.Object({
  type: Type.Literal('album'),
  id: Type.String(),
  title: Type.String(),
  artists: Type.Array(CreditedArtist),
  year: Type.Optional(Type.Integer()),
  cover: Type.Optional(Cover),
});

/** A playlist hit of a search. */
const SearchPlaylist = Type.Object({
  type: Type.Literal('playlist'),
  id: Type.String(),
  title: Type.String(),
  author: Type.Optional(Type.String()),
  cover: Type.Optional(Cover),
});

/** One search hit, told apart by `type`. */
export const SearchItem = Type.Union([SearchTrack, SearchArtist, SearchAlbum, SearchPlaylist]);
/** One search hit. */
export type SearchItem = Static<typeof SearchItem>;

/** Answer of `GET /v1/catalog/search`: hits in the catalog's ranking order. */
export const SearchResponse = Items(SearchItem);
/** Answer of `GET /v1/catalog/search`. */
export type SearchResponse = Static<typeof SearchResponse>;

/** An album on an artist page. */
const ArtistAlbum = Type.Object({
  id: Type.String(),
  title: Type.String(),
  year: Type.Optional(Type.Integer()),
  cover: Type.Optional(Cover),
  explicit: Type.Optional(Type.Boolean()),
  /** known for soundcloud sets only */
  trackCount: Type.Optional(Type.Integer()),
});
/** An album on an artist page. */
export type ArtistAlbum = Static<typeof ArtistAlbum>;

/** A single or EP on an artist page. */
const ArtistSingle = Type.Composite([
  ArtistAlbum,
  Type.Object({ releaseType: Type.Union([Type.Literal('single'), Type.Literal('ep')]) }),
]);
/** A single or EP on an artist page. */
export type ArtistSingle = Static<typeof ArtistSingle>;

/** Answer of `GET /v1/catalog/artists/:id`. */
export const ArtistDetails = Type.Object({
  type: Type.Literal('artist'),
  id: Type.String(),
  name: Type.String(),
  cover: Type.Optional(Cover),
  /** as youtube music shows it, e.g. `1.2M monthly audience` */
  monthlyListeners: Type.Optional(Type.String()),
  /** youtube subscribers or soundcloud followers */
  followers: Type.Optional(Type.Integer({ minimum: 0 })),
  /** the youtube or soundcloud description, else the genius one */
  bio: Type.Optional(Type.String()),
  /** the artist's picture on genius (images.genius.com) */
  geniusImageUrl: Type.Optional(Type.String()),
  /** other names genius knows the artist by */
  geniusAka: Type.Optional(Type.Array(Type.String())),
  /** the artist's own genius account */
  geniusUsername: Type.Optional(Type.String()),
  verified: Type.Boolean(),
  /** top songs */
  tracks: Type.Array(Track),
  albums: Type.Array(ArtistAlbum),
  singles: Type.Array(ArtistSingle),
});
/** Answer of `GET /v1/catalog/artists/:id`. */
export type ArtistDetails = Static<typeof ArtistDetails>;

/** Answer of `GET /v1/catalog/albums/:id`. */
export const AlbumDetails = Type.Object({
  type: Type.Literal('album'),
  id: Type.String(),
  title: Type.String(),
  artists: Type.Array(CreditedArtist),
  year: Type.Optional(Type.Integer()),
  cover: Type.Optional(Cover),
  trackCount: Type.Optional(Type.Integer()),
  tracks: Type.Array(Track),
});
/** Answer of `GET /v1/catalog/albums/:id`. */
export type AlbumDetails = Static<typeof AlbumDetails>;

/** Answer of `GET /v1/catalog/playlists/:id`. */
export const PlaylistDetails = Type.Object({
  type: Type.Literal('playlist'),
  id: Type.String(),
  title: Type.String(),
  author: Type.Optional(Type.String()),
  description: Type.Optional(Type.String()),
  year: Type.Optional(Type.Integer()),
  cover: Type.Optional(Cover),
  trackCount: Type.Optional(Type.Integer()),
  tracks: Type.Array(Track),
});
/** Answer of `GET /v1/catalog/playlists/:id`. */
export type PlaylistDetails = Static<typeof PlaylistDetails>;

/** Answer of `GET /v1/catalog/tracks/:id`: the track and, when known, its release year. */
export const TrackDetails = Type.Composite([
  Track,
  Type.Object({ releaseDate: Type.Optional(Type.String({ description: 'release year, e.g. 2021' })) }),
]);
/** Answer of `GET /v1/catalog/tracks/:id`. */
export type TrackDetails = Static<typeof TrackDetails>;
