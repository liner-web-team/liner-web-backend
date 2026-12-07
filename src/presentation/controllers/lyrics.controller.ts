/**
 * HTTP-контроллер текстов песен LINER.
 * Получает ID, метаданные трека и пользователя,
 * передаёт запрос в прикладной сервис LyricsService.
 */

import type { FastifyRequest } from "fastify";

import type { LyricsResolveParams } from "../dto/lyrics.dto.js";
import type { LyricsResolveQuery } from "../../application/dto/lyrics.dto.js";

import type { createLyricsService } from "../../application/services/lyrics.service.js";

import { AppError } from "../errors/app-error.js";

// Зависимости, необходимые контроллеру текстов песен.
interface LyricsControllerDependencies {
  lyricsService: Pick<
    ReturnType<typeof createLyricsService>,
    "resolve"
  >;
}

export class LyricsController {
  constructor(
    private readonly dependencies: LyricsControllerDependencies,
  ) {}

  // Получает лучшую доступную версию текста песни.
  async resolve(
    request: FastifyRequest<{
      Params: LyricsResolveParams;
      Querystring: LyricsResolveQuery;
    }>,
  ) {
    const userId = request.authUserId;

    if (!userId) {
      throw new AppError(
        "Authentication required",
        401,
        "UNAUTHORIZED",
      );
    }

    const { id } = request.params;
    const { title, artist, durationMs } = request.query;

    return this.dependencies.lyricsService.resolve(
      id,
      userId,
      {
        ...(title !== undefined && { title }),
        ...(artist !== undefined && { artist }),
        ...(durationMs !== undefined && { durationMs }),
      },
    );
  }
}