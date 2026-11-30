// Сервис получения текстов песен LINER. Передаёт ID трека, метаданные и пользовательский контекст
// в Lyrics API, обрабатывает отсутствие текста песни.

import { isAxiosError } from "axios";
import type { AxiosInstance } from "axios";

import type { LyricsResolveQuery, LyricsResolveResponse } from "../shared/contracts/lyrics.js";
import { createLinerRequestConfig } from "../integrations/liner/request-context.js";
import { AppError } from "../shared/errors/app-error.js";

interface LyricsErrorResponse {
  code?: string;
}

export function createLyricsService(lyricsClient: AxiosInstance) {
  return {
    // Получает лучшую доступную версию текста по ID и метаданным.
    async resolve(
      trackId: string,
      userId: string,
      metadata: LyricsResolveQuery = {},
    ): Promise<LyricsResolveResponse> {
      try {
        const response = await lyricsClient.get<LyricsResolveResponse>(
          `/v1/tracks/${encodeURIComponent(trackId)}/lyrics/resolve`,
          {
            ...createLinerRequestConfig(userId),
            params: metadata,
          },
        );

        return response.data;
      } catch (error: unknown) {
        // Преобразует отсутствие текста в ожидаемую ошибку приложения.
        if (
          isAxiosError<LyricsErrorResponse>(error) &&
          error.response?.status === 404 &&
          error.response.data?.code === "LYRICS_NOT_FOUND"
        ) {
          throw new AppError("Lyrics not found", 404, "LYRICS_NOT_FOUND");
        }

        if (
          isAxiosError<LyricsErrorResponse>(error) &&
          error.response?.status === 404 &&
          error.response.data?.code === "LYRICS_INSTRUMENTAL"
        ) {
          throw new AppError(
            "Track is instrumental",
            404,
            "LYRICS_INSTRUMENTAL",
          );
        }
        // Остальные ошибки передаются централизованному обработчику.
        throw error;
      }
    },
  };
}
