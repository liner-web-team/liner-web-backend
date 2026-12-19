// Инфраструктурная реализация репозитория событий воспроизведения.
// Обеспечивает сохранение истории прослушивания через Drizzle ORM.

import type { createDatabase } from "../database/postgres.connection.js";
import { history } from "../database/schema/history.schema.js";

import type { PlaybackEventRepository } from "../../application/interfaces/repositories/playback-event-repository.interface.js";

type Database = ReturnType<typeof createDatabase>["db"];

export function createPlaybackEventRepository(
  db: Database,
): PlaybackEventRepository {
  return {
    async create(input) {
      await db.insert(history).values({
        userId: input.userId,
        playbackSessionId: input.playbackSessionId,
        listeningSessionId: input.listeningSessionId,
        trackId: input.trackId,
        trackSnapshot: input.trackSnapshot,
        playedDurationMs: input.playedDurationMs,
        trackDurationMs: input.trackDurationMs ?? null,
        completionRate: input.completionRate,
        completed: input.completed,
        skipped: input.skipped,
        loopCount: input.loopCount,
        hasSeekBackward: input.hasSeekBackward,
        contextType: input.context?.type ?? null,
        contextId: input.context?.id ?? null,
      });
    },
  };
}