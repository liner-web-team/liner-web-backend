/**
 * Прикладные контракты управления плейлистами LINER.
 * Описывают краткие и расширенные представления
 * плейлистов, их содержимое и понравившиеся треки.
 */

import type { Playlist } from "../../domain/entities/playlist.entity.js";
import type { PlaylistItem } from "../../domain/entities/playlist-item.entity.js";
import type { Track } from "../../domain/entities/track.entity.js";
import type { Cover } from "../../domain/models/cover.js";

import type { PublicUser } from "./user.dto.js";

// Краткая информация о плейлисте.
export interface PlaylistSummary extends Playlist {
  revision: number;
  trackCount: number;
  durationMs: number;
  cover?: Cover;
  createdAt: string;
  updatedAt: string;
}

// Плейлист с полным списком треков.
export interface PlaylistDetails extends PlaylistSummary {
  tracks: Track[];
}

// Представление пользовательского плейлиста.
export interface UserPlaylist extends Playlist {
  isPublic: boolean;
  createdAt: string;
  updatedAt: string;
  revision: number;
  ownerId?: string;

  owner?: Pick<
    PublicUser,
    "id" | "username" | "displayName" | "avatarUrl"
  >;
}

// Элемент пользовательского плейлиста.
export type UserPlaylistItem = PlaylistItem;

// Страница понравившихся музыкальных треков.
export interface LikedTracksPage {
  items: {
    track: Track;
    likedAt: string;
  }[];

  nextCursor: string | null;
}