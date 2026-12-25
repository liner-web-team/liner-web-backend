//Контракт сервиса получения истории прослушивания.

import type {
  PlaybackHistoryQuery,
  PlaybackHistoryResponse,
} from "../../dto/history.dto.js";

export interface PlaybackHistoryService {
  getHistory(
    userId: string,
    query: PlaybackHistoryQuery,
  ): Promise<PlaybackHistoryResponse>;
}