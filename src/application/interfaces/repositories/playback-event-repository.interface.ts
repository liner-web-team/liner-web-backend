/**
 * Контракт репозитория событий воспроизведения.
 * Определяет параметры записи события и результат его сохранения.
 */

import type { Track } from "../../../domain/entities/track.entity.js";
import type { PlaybackContext } from "../../../domain/models/playback-context.js";

// Возможные результаты сохранения события воспроизведения.
export type CreatePlaybackEventResult =
  | "created"
  | "duplicate"
  | "conflict";

// Параметры создания события воспроизведения.
export interface CreatePlaybackEventInput {
  userId: string;
  playbackSessionId: string;
  listeningSessionId: string;
  trackId: string;
  trackSnapshot: Track;
  playedDurationMs: number;
  trackDurationMs?: number;
  completionRate: number;
  completed: boolean;
  skipped: boolean;
  loopCount: number;
  hasSeekBackward: boolean;
  context?: PlaybackContext;
}

// Контракт сохранения событий воспроизведения.
export interface PlaybackEventRepository {
  // Сохраняет событие с защитой от повторной записи.
  create(
    input: CreatePlaybackEventInput,
  ): Promise<CreatePlaybackEventResult>;

  // Определяет владельца существующего события воспроизведения.
  findOwnerByPlaybackSessionId(
    playbackSessionId: string,
  ): Promise<string | null>;
}

