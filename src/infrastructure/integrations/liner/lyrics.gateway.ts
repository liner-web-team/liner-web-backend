// Инфраструктурная реализация получения
// текстов песен LINER через Axios.

import { isAxiosError } from "axios";
import type { AxiosInstance } from "axios";

import type { LyricsGateway } from "../../../application/interfaces/integrations/lyrics-gateway.interface.js";

import type { LyricsResolveResponse } from "../../../application/dto/lyrics.dto.js";
import type { ApiLyricsResolveResponse } from "./dto/lyrics.api.dto.js";
import { LyricsError } from "../../../application/errors/lyrics.error.js";


import { createLinerRequestConfig } from "./request-context.js";
import { mapUpstreamError } from "./upstream-error.mapper.js";

interface LyricsErrorResponse {
  code?: string;
}

export function createLyricsGateway(
  lyricsClient: AxiosInstance,
): LyricsGateway {
  return {
    async resolve(
      trackId,
      userId,
      metadata = {},
    ): Promise<LyricsResolveResponse> {
      try {
        const response =
          await lyricsClient.get<ApiLyricsResolveResponse>(
            `/v1/tracks/${encodeURIComponent(trackId)}/lyrics/resolve`,
            {
              ...createLinerRequestConfig(userId),
              params: metadata,
            },
          );

        return response.data;
      } catch (error: unknown) {
        if (
          isAxiosError<LyricsErrorResponse>(error) &&
          error.response?.status === 404 &&
          error.response.data?.code === "LYRICS_NOT_FOUND"
        ) {
          throw new LyricsError(
            "Lyrics not found",
            "LYRICS_NOT_FOUND",
          );
        }

        if (
          isAxiosError<LyricsErrorResponse>(error) &&
          error.response?.status === 404 &&
          error.response.data?.code === "LYRICS_INSTRUMENTAL"
        ) {
          throw new LyricsError(
            "Track is instrumental",
            "LYRICS_INSTRUMENTAL",
          );
        }

        throw mapUpstreamError(error);
      }
    },
  };
}