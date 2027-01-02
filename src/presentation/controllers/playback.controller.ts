import type { FastifyRequest } from "fastify";

import type { PlaybackResolveParams } from "../dto/playback.dto.js";
import type { PlaybackService } from "../../application/interfaces/services/playback-service.interface.js";

import { AppError } from "../errors/app-error.js";

//Зависимости контроллера воспроизведения.
interface PlaybackControllerDependencies {
  playbackService: Pick<PlaybackService, "resolve">;
}

//HTTP-контроллер воспроизведения аудио LINER.
export class PlaybackController {
  constructor(
    private readonly dependencies: PlaybackControllerDependencies,
  ) {}

  async resolve(
    request: FastifyRequest<{
      Params: PlaybackResolveParams;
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

    return this.dependencies.playbackService.resolve({
      trackId: id,
      userId,
    });
  }
}