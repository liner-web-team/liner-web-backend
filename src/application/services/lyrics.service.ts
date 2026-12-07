// Прикладной сервис получения текстов песен LINER.

import type { LyricsGateway } from "../interfaces/integrations/lyrics-gateway.interface.js";

import type {
  LyricsResolveQuery,
  LyricsResolveResponse,
} from "../dto/lyrics.dto.js";

export function createLyricsService(
  lyricsGateway: LyricsGateway,
) {
  return {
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