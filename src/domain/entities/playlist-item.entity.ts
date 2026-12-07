/**
 * Доменная сущность элемента музыкального плейлиста.
 * Содержит музыкальный трек, его позицию в плейлисте
 * и дату добавления.
 */

import type { Track } from "./track.entity.js";

export interface PlaylistItem {
  id: string;
  track: Track;
  position: number;
  addedAt: string;
}