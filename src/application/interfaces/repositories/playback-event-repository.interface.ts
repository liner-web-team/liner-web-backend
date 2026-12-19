// Контракт репозитория для сохранения событий воспроизведения.

import type { Track } from "../../../domain/entities/track.entity.js";
import type { PlaybackContext } from "../../../domain/models/playback-context.js";

export interface PlaybackEventRepository {
  create(input: CreatePlaybackEventInput): Promise<void>;
}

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