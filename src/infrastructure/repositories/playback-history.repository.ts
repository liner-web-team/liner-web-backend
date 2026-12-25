//Получает персональную историю прослушивания из PostgreSQL.

import { and, desc, eq, sql, type SQL } from "drizzle-orm";

import type { createDatabase } from "../database/postgres.connection.js";
import { history } from "../database/schema/history.schema.js";
import { mapPlaybackHistoryItem } from "../mappers/playback-history.mapper.js";
import type { PlaybackHistoryRepository } from "../../application/interfaces/repositories/playback-history-repository.interface.js";

type Database = ReturnType<typeof createDatabase>["db"];

//Создаёт репозиторий чтения истории прослушивания.
export function createPlaybackHistoryRepository(
  db: Database,
): PlaybackHistoryRepository {
  return {
    async findPage(input) {
      let cursorCondition: SQL | undefined;

      if (input.cursor !== undefined) {
        //Находит опорную запись только среди событий пользователя.
        const [anchor] = await db
          .select({
            id: history.id,
            createdAt: sql<string>`${history.createdAt}::text`,
          })
          .from(history)
          .where(
            and(
              eq(history.userId, input.userId),
              eq(history.id, input.cursor),
            ),
          )
          .limit(1);

        if (!anchor) {
          return null;
        }

        //Выбирает записи, расположенные после курсора.
        cursorCondition = sql`
          (${history.createdAt}, ${history.id}) <
          (${anchor.createdAt}::timestamptz, ${anchor.id}::uuid)
        `;
      }

      //Получает историю только текущего пользователя.
      const rows = await db
        .select()
        .from(history)
        .where(
          and(
            eq(history.userId, input.userId),
            cursorCondition,
          ),
        )
        .orderBy(
          desc(history.createdAt),
          desc(history.id),
        )
        .limit(input.limit);

      return rows.map(mapPlaybackHistoryItem);
    },
  };
}