/**
 * HTTP-маршруты получения текстов песен LINER.
 *
 * Проверяют JWT, валидируют ID и метаданные трека,
 * передают запрос в LyricsController.
 *
 * Получают контроллер и middleware авторизации извне.
 */

import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type { LyricsResolveParams } from "../dto/lyrics.dto.js";
import type { LyricsResolveQuery } from "../../application/dto/lyrics.dto.js";

import type { LyricsController } from "../controllers/lyrics.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

// Зависимости, необходимые маршрутам текстов песен.
interface LyricsRoutesOptions {
  requireAuth: RequireAuth;

  getLyricsController: (
    request: FastifyRequest,
  ) => Pick<LyricsController, "resolve">;
}

export const lyricsRoutes: FastifyPluginAsync<
  LyricsRoutesOptions
> = async (app, options) => {
  // Получает лучшую доступную версию текста песни.
  app.get<{
    Params: LyricsResolveParams;
    Querystring: LyricsResolveQuery;
  }>(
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
              pattern: "^(?:[A-Za-z0-9_-]{11}|sc:[0-9]+)$",
            },
          },
        },

        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            title: {
              type: "string",
              minLength: 1,
            },
            artist: {
              type: "string",
              minLength: 1,
            },
            durationMs: {
              type: "integer",
              minimum: 1,
            },
          },
        },
      },
    },
    async (request) => {
      const controller =
        options.getLyricsController(request);

      return controller.resolve(request);
    },
  );
};