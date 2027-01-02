/**
 * Прикладные контракты рейтинга популярных треков LINER.
 * Описывают периоды формирования рейтинга,
 * показатели популярности и результаты получения статистики.
 */

import type { Track } from "../../domain/entities/track.entity.js";

// Период формирования рейтинга популярности.
export type PopularTimeWindow =
  | "24h"
  | "7d"
  | "30d"
  | "all";

// Музыкальный трек в рейтинге популярности.
export interface PopularTrackItem {
  rank: number;
  track: Track;
  playCount: number;
  uniqueListeners: number;
  score: number;

  viewer?: {
    liked: boolean;
  };
}

// Результат получения рейтинга популярных треков.
export interface PopularTracksResponse {
  window: PopularTimeWindow;
  generatedAt: string;
  items: PopularTrackItem[];
}