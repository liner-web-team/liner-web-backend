// Контракт взаимодействия приложения с сервисом текстов песен LINER.

import type {
  LyricsResolveQuery,
  LyricsResolveResponse,
} from "../../dto/lyrics.dto.js";

export interface LyricsGateway {
  resolve(
    trackId: string,
    userId: string,
    metadata?: LyricsResolveQuery,
  ): Promise<LyricsResolveResponse>;
}