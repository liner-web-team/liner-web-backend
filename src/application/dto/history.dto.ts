/**
 * Прикладные контракты истории прослушивания LINER.
 * Описывают параметры записи событий воспроизведения,
 * записи истории и результаты их получения.
 */

import type { Track } from "../../domain/entities/track.entity.js";
import type { PlaybackContext } from "../../domain/models/playback-context.js";

// Входные данные сценария записи события воспроизведения.
export interface RecordPlaybackEventRequest {
  playbackSessionId: string;
  listeningSessionId: string;
  trackId: string;
  trackSnapshot?: Track;
  playedDurationMs: number;
  trackDurationMs?: number;
  completionRate: number;
  completed?: boolean;
  skipped?: boolean;
  loopCount?: number;
  hasSeekBackward?: boolean;
  context?: PlaybackContext;
}

// Запись в истории прослушивания пользователя.
export interface PlaybackHistoryItem {
  id: string;
  playbackSessionId: string;
  listeningSessionId: string;
  track: Track;
  playedDurationMs: number;
  completionRate: number;
  completed: boolean;
  skipped: boolean;
  loopCount: number;
  hasSeekBackward: boolean;
  context?: PlaybackContext;
  listenedAt: string;
}

// Результат получения истории прослушивания.
export interface PlaybackHistoryResponse {
  items: PlaybackHistoryItem[];
  nextCursor: string | null;
}

//Параметры получения истории прослушивания.
export interface PlaybackHistoryQuery {
  limit?: number;
  cursor?: string;
}