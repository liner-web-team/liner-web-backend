import type { PlaybackHistoryRepository } from "../../application/interfaces/repositories/playback-history-repository.interface.js";
import type { PlaybackHistoryService } from "../../application/interfaces/services/playback-history-service.interface.js";
import { PlaybackHistoryError } from "../../application/errors/playback.error.js";

const DEFAULT_HISTORY_LIMIT = 30;
const MAX_HISTORY_LIMIT = 100;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

//Сервис получения истории прослушивания пользователя.
export function createPlaybackHistoryService(
  repository: PlaybackHistoryRepository,
): PlaybackHistoryService {
  return {
    async getHistory(userId, query) {
      const limit = query.limit ?? DEFAULT_HISTORY_LIMIT;

      //Проверяем размер страницы.
      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_HISTORY_LIMIT
      ) {
        throw new PlaybackHistoryError("INVALID_HISTORY_QUERY");
      }

      //Проверяем формат курсора.
      if (
        query.cursor !== undefined &&
        !UUID_PATTERN.test(query.cursor)
      ) {
        throw new PlaybackHistoryError("INVALID_HISTORY_CURSOR");
      }

      //Получаем дополнительную запись для проверки следующей страницы.
      const rows = await repository.findPage({
        userId,
        limit: limit + 1,
        ...(query.cursor !== undefined && {
          cursor: query.cursor,
        }),
      });

      if (rows === null) {
        throw new PlaybackHistoryError("INVALID_HISTORY_CURSOR");
      }

      const hasNext = rows.length > limit;
      const items = rows.slice(0, limit);

      return {
        items,
        nextCursor: hasNext
          ? (items.at(-1)?.id ?? null)
          : null,
      };
    },
  };
}