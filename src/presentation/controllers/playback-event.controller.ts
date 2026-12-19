import type { FastifyRequest } from "fastify";

import type { RecordPlaybackEventRequest } from "../../application/dto/history.dto.js";
import type { PlaybackEventService } from "../../application/interfaces/services/playback-event-service.interface.js";

import { AppError } from "../errors/app-error.js";

// Зависимости контроллера записи событий воспроизведения.
interface PlaybackEventControllerDependencies {
  playbackEventService: Pick<PlaybackEventService, "record">;
}

// HTTP-контроллер записи событий воспроизведения LINER.
export class PlaybackEventController {
  // Создаёт контроллер с внедрёнными зависимостями.
  constructor(
    private readonly dependencies: PlaybackEventControllerDependencies,
  ) {}

  // Передаёт событие воспроизведения от авторизованного пользователя.
  async record(
    request: FastifyRequest<{
      Body: RecordPlaybackEventRequest;
    }>,
  ): Promise<void> {
    const userId = request.authUserId;

    // Запрещаем запись события без авторизованного пользователя.
    if (!userId) {
      throw new AppError(
        "Authentication required",
        401,
        "UNAUTHORIZED",
      );
    }

    // Передаём доверенный идентификатор пользователя и данные события.
    await this.dependencies.playbackEventService.record(
      userId,
      request.body,
    );
  }
}