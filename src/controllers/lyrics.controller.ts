
/**
 * Контроллер текстов песен LINER.
 * Получает ID, метаданные трека и пользователя,
 * передаёт запрос в LyricsService.
 */

import type { FastifyRequest } from "fastify";

import type { AppDependencies } from "../composition/container.js";

import type {
  LyricsResolveParams,
  LyricsResolveQuery,
} from "../shared/contracts/lyrics.js";

import { AppError } from "../shared/errors/app-error.js";

export class LyricsController {
  constructor(
    private readonly dependencies: Pick<
      AppDependencies,
      "lyricsService"
    >,
  ) { }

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
