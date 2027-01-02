
//Контракт сервиса получения текстов песен LINER.

import type {
  LyricsResolveQuery,
  LyricsResolveResponse,
} from "../../dto/lyrics.dto.js";

export interface LyricsService {
  //Выполняет поиск текста музыкальной композиции.
  resolve(
    trackId: string,
    userId: string,
    metadata?: LyricsResolveQuery,
  ): Promise<LyricsResolveResponse>;
}
