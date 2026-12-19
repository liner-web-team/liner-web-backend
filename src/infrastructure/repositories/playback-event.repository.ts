import { eq } from "drizzle-orm";

import type { createDatabase } from "../database/postgres.connection.js";
import { history } from "../database/schema/history.schema.js";
import type { PlaybackEventRepository } from "../../application/interfaces/repositories/playback-event-repository.interface.js";

type Database = ReturnType<typeof createDatabase>["db"];

// Создаёт репозиторий событий воспроизведения.
export function createPlaybackEventRepository(
  db: Database,
): PlaybackEventRepository {

  // Определяет владельца существующего события воспроизведения.
  async function findOwnerByPlaybackSessionId(
    playbackSessionId: string,
  ): Promise<string | null> {
    const [existing] = await db
      .select({
        userId: history.userId,
      })
      .from(history)
      .where(eq(history.playbackSessionId, playbackSessionId))
      .limit(1);

    return existing?.userId ?? null;
  }

  return {
    findOwnerByPlaybackSessionId,

    // Сохраняет событие и определяет результат дедупликации.
    async create(input) {
      const inserted = await db
        .insert(history)
        .values({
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
        })
        .onConflictDoNothing({
          target: history.playbackSessionId,
        })
        .returning({
          id: history.id,
        });

      // Новое событие успешно сохранено.
      if (inserted.length > 0) {
        return "created";
      }

      // Определяем владельца ранее сохранённого события.
      const ownerId = await findOwnerByPlaybackSessionId(
        input.playbackSessionId,
      );

      // Проверяем наличие конфликтующей записи.
      if (ownerId === null) {
        throw new Error(
          "Conflicting playback event was not found",
        );
      }

      // Повторная отправка события его владельцем.
      if (ownerId === input.userId) {
        return "duplicate";
      }

      // Идентификатор события принадлежит другому пользователю.
      return "conflict";
    },
  };
}