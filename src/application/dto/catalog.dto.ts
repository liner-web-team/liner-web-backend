/**
 * Прикладные контракты поиска в музыкальном каталоге LINER.
 * Определяют категории поиска и структуру результатов
 * на основе доменных сущностей.
 */

import type { Track } from "../../domain/entities/track.entity.js";
import type { Artist } from "../../domain/entities/artist.entity.js";
import type { Album } from "../../domain/entities/album.entity.js";
import type { Playlist } from "../../domain/entities/playlist.entity.js";
import type { Cover } from "../../domain/models/cover.js";

// Допустимые категории поиска.
export type SearchType =
  | "all"
  | "track"
  | "artist"
  | "album"
  | "playlist";

export const SEARCH_TYPES: readonly SearchType[] = [
  "all",
  "track",
  "artist",
  "album",
  "playlist",
];

// Исполнитель в результатах поиска.
export interface SearchArtistItem extends Artist {
  type: "artist";
}

// Альбом в результатах поиска.
export interface SearchAlbumItem extends Album {
  type: "album";
}

// Плейлист в результатах поиска.
export interface SearchPlaylistItem
  extends Pick<Playlist, "id" | "title"> {
  type: "playlist";
  author?: string;
  cover?: Cover;
}

// Возможные типы результатов поиска.
export type SearchResult =
  | (Track & {
      type: "track";
      viewer?: { liked: boolean };
    })
  | SearchArtistItem
  | SearchAlbumItem
  | SearchPlaylistItem;

// Результат прикладного сценария поиска.
export type SearchResponse = {
  items: SearchResult[];
};