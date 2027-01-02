
//Сервис получения текстов песен LINER.

import type { LyricsService } from "../../application/interfaces/services/lyrics-service.interface.js";

import type { LyricsGateway } from "../../application/interfaces/integrations/lyrics-gateway.interface.js";

import type {
  LyricsResolveQuery,
  LyricsResolveResponse,
} from "../../application/dto/lyrics.dto.js";

export function createLyricsService(
  lyricsGateway: LyricsGateway,
): LyricsService {
  return {
    //Выполняет поиск текста музыкальной композиции.
    async resolve(
      trackId: string,
      userId: string,
      metadata: LyricsResolveQuery = {},
    ): Promise<LyricsResolveResponse> {
      return lyricsGateway.resolve(
        trackId,
        userId,
        metadata,
      );
    },
  };
}
