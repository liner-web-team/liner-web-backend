/**
 * Внешние контракты плейлистов и понравившихся
 * музыкальных треков LINER.
 *
 * Сохраняют исходную структуру данных API
 * независимо от внутренних прикладных моделей.
 */

import type { Cover } from "../../../../domain/models/cover.js";
import type { Track } from "../../../../domain/entities/track.entity.js";

import type { ApiTrack } from "./track.api.dto.js";

// Краткая информация о плейлисте.
export interface ApiPlaylistSummary {
  id: string;
  title: string;
  description?: string;
  revision: number;
  trackCount: number;
  durationMs: number;
  cover?: Cover;
  createdAt: string;
  updatedAt: string;
}

// Подробная информация о плейлисте.
export interface ApiPlaylistDetails extends ApiPlaylistSummary {
  tracks: Track[];
}

// Пользовательский плейлист и его владелец.
export interface ApiUserPlaylist {
  id: string;
  title: string;
  description?: string;
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  revision: number;
  ownerId?: string;

  owner?: {
    id: string;
    username?: string | null;
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

// Элемент пользовательского плейлиста.
export interface ApiUserPlaylistItem {
  id: string;
  track: ApiTrack;
  position: number;
  addedAt: string;
}

// Страница понравившихся музыкальных треков.
export interface ApiLikedTracksPage {
  items: {
    track: ApiTrack;
    likedAt: string;
  }[];

  nextCursor: string | null;
}