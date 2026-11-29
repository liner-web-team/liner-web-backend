
/**
 * HTTP-маршруты получения текстов песен LINER.
 * Проверяют JWT, валидируют ID и метаданные трека,
 * передают запрос в LyricsController.
 */

import type { FastifyPluginAsync } from "fastify";

import type {
  LyricsResolveParams,
  LyricsResolveQuery,
} from "../shared/contracts/lyrics.js";

import { requireAuth } from "../shared/security/require-auth.js";

export const lyricsRoutes: FastifyPluginAsync = async (app) => {
  // Получает лучшую доступную версию текста песни.
  app.get<{
    Params: LyricsResolveParams;
    Querystring: LyricsResolveQuery;
  }>(
    "/tracks/:id/resolve",
    {
      preHandler: requireAuth,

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
      const controller = request.diScope.resolve(
        "lyricsController",
      );

      return controller.resolve(request);
    },
  );
};
