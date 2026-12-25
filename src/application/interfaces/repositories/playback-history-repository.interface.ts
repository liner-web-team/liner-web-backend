//Контракт репозитория чтения истории прослушивания.

import type { PlaybackHistoryItem } from "../../dto/history.dto.js";

export interface PlaybackHistoryPageInput {
  userId: string;
  limit: number;
  cursor?: string;
}

export interface PlaybackHistoryRepository {
  //Возвращает записи пользователя или null при некорректном курсоре.
  findPage(
    input: PlaybackHistoryPageInput,
  ): Promise<PlaybackHistoryItem[] | null>;
}