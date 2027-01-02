/**
 * Контракты внешнего Catalog API.
 * Описывают структуру данных музыкального
 * микросервиса LINER: поиск, исполнителей,
 * альбомы, плейлисты и радио.
 */

import type { Cover } from "../../../../domain/models/cover.js";
import type { ApiTrack } from "./track.api.dto.js";

// Исполнитель во внешнем каталоге.
export interface ApiArtist {
  type: "artist";
  id: string;
  name: string;
  cover?: Cover;
}

// Альбом во внешнем каталоге.
export interface ApiAlbum {
  type: "album";
  id: string;
  title: string;
  artists: {
    id: string;
    name: string;
  }[];
  year?: number;
  cover?: Cover;
}

// Плейлист во внешнем каталоге.
export interface ApiPlaylist {
  type: "playlist";
  id: string;
  title: string;
  author?: string;
  cover?: Cover;
}

// Возможные элементы результата внешнего поиска.
export type ApiSearchItem =
  | (ApiTrack & { type: "track" })
  | ApiArtist
  | ApiAlbum
  | ApiPlaylist;

// Ответ внешнего Catalog API при поиске.
export interface ApiSearchResponse {
  items: ApiSearchItem[];
}

// Краткая информация об альбоме исполнителя.
export interface ApiArtistAlbum {
  id: string;
  title: string;
  year?: number;
  cover?: Cover;
  explicit?: boolean;
  totalTracks?: number;
  trackCount?: number;
}

// Информация о музыкальном релизе исполнителя.
export interface ApiArtistRelease extends ApiArtistAlbum {
  releaseType: "single" | "ep";
}

// Подробная информация о музыкальном исполнителе.
export interface ApiArtistDetails {
  type: "artist";
  id: string;
  name: string;
  bio?: string;
  cover?: Cover;
  monthlyListeners?: string;
  verified: boolean;
  geniusImageUrl?: string;
  geniusAka?: string[];
  geniusUsername?: string;
  tracks: ApiTrack[];
  albums: ApiArtistAlbum[];
  singles: ApiArtistRelease[];
}

// Подробная информация о музыкальном альбоме.
export interface ApiAlbumDetails {
  type: "album";
  id: string;
  title: string;
  artists: {
    id: string;
    name: string;
  }[];
  year?: number;
  cover?: Cover;
  trackCount?: number;
  durationMs?: number;
  tracks: ApiTrack[];
}

// Подробная информация о плейлисте внешнего каталога.
export interface ApiCatalogPlaylistDetails {
  type: "playlist";
  id: string;
  title: string;
  author?: string;
  description?: string;
  year?: number;
  cover?: Cover;
  trackCount?: number;
  durationMs?: number;
  tracks: ApiTrack[];
}

// Музыкальный трек, полученный в режиме радио.
export interface ApiRadioTrack {
  id: string;
  title: string;
  artists: {
    id: string;
    name: string;
  }[];
  album?: {
    id: string;
    title: string;
  };
  durationMs: number;
  cover?: Cover;
  explicit?: boolean;
}

// Ответ API со списком автоматически подобранных треков.
export interface ApiRadioResponse {
  items: ApiRadioTrack[];
}

// Ответ внешнего Catalog API при получении трека по ID.
export interface ApiCatalogTrackDetails extends ApiTrack {
  durationMs: number | null;
  releaseDate?: string;
}