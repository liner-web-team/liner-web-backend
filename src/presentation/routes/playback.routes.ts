import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type { PlaybackResolveParams } from "../dto/playback.dto.js";
import type { PlaybackController } from "../controllers/playback.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

//Зависимости, необходимые маршрутам воспроизведения.
interface PlaybackRoutesOptions {
  requireAuth: RequireAuth;

  getPlaybackController: (
    request: FastifyRequest,
  ) => Pick<PlaybackController, "resolve">;
}

//HTTP-маршруты воспроизведения аудио LINER.
export const playbackRoutes: FastifyPluginAsync<
  PlaybackRoutesOptions
> = async (app, options) => {
  app.get<{ Params: PlaybackResolveParams }>(
    "/tracks/:id/resolve",
    {
      preHandler: options.requireAuth,

      schema: {
        params: {
          type: "object",
          required: ["id"],
          additionalProperties: false,
          properties: {
            id: {
              type: "string",
              pattern: "^(?:[A-Za-z0-9_-]{11}|sc:[1-9][0-9]{0,19})$",
            },
          },
        },
      },
    },
    async (request) => {
      const controller =
        options.getPlaybackController(request);

      return controller.resolve(request);
    },
  );
};