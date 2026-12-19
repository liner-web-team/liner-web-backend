/**
 * Контракт сервиса записи событий воспроизведения.
 * Определяет прикладной сценарий сохранения
 * истории прослушивания пользователя.
 */

import type {
  RecordPlaybackEventRequest,
} from "../../dto/history.dto.js";

export interface PlaybackEventService {
  record(
    userId: string,
    input: RecordPlaybackEventRequest,
  ): Promise<void>;
}