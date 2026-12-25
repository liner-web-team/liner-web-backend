import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type { PlaybackHistoryQuery } from "../../application/dto/history.dto.js";
import type { PlaybackHistoryController } from "../controllers/playback-history.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

//Зависимости маршрута истории прослушивания.
interface PlaybackHistoryRoutesOptions {
  requireAuth: RequireAuth;

  getPlaybackHistoryController: (
    request: FastifyRequest,
  ) => Pick<PlaybackHistoryController, "getHistory">;
}

//Регистрирует защищённый маршрут получения истории.
export const playbackHistoryRoutes: FastifyPluginAsync<
  PlaybackHistoryRoutesOptions
> = async (app, options) => {
  app.get<{ Querystring: PlaybackHistoryQuery }>(
    "/history",
    {
      preHandler: options.requireAuth,

      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,

          properties: {
            limit: {
              type: "integer",
            },
            cursor: {
              type: "string",
            },
          },
        },
      },
    },

    async (request, reply) => {
      const controller =
        options.getPlaybackHistoryController(request);

      const result = await controller.getHistory(request);

      //Запрещаем кеширование персональной истории.
      return reply
        .header("Cache-Control", "private, no-store")
        .code(200)
        .send(result);
    },
  );
};