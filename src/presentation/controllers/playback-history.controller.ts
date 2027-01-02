import type { FastifyRequest } from "fastify";

import type {
  PlaybackHistoryQuery,
  PlaybackHistoryResponse,
} from "../../application/dto/history.dto.js";

import type { PlaybackHistoryService } from "../../application/interfaces/services/playback-history-service.interface.js";

import { AppError } from "../errors/app-error.js";

//Зависимости контроллера истории прослушивания.
interface PlaybackHistoryControllerDependencies {
  playbackHistoryService: Pick<PlaybackHistoryService, "getHistory">;
}

//HTTP-контроллер истории прослушивания.
export class PlaybackHistoryController {
  constructor(
    private readonly dependencies: PlaybackHistoryControllerDependencies,
  ) {}

  //Получает историю авторизованного пользователя.
  async getHistory(
    request: FastifyRequest<{
      Querystring: PlaybackHistoryQuery;
    }>,
  ): Promise<PlaybackHistoryResponse> {
    const userId = request.authUserId;

    if (!userId) {
      throw new AppError(
        "Authentication required",
        401,
        "UNAUTHORIZED",
      );
    }

    return this.dependencies.playbackHistoryService.getHistory(
      userId,
      request.query,
    );
  }
}
