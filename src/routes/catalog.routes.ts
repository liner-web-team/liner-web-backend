
/**
 * HTTP-маршруты музыкального каталога LINER.
 * Проверяют JWT пользователя, валидируют параметры поиска
 * и передают запрос в CatalogController через Awilix.
 */

import type { FastifyPluginAsync } from "fastify";

import type { SearchType } from "../shared/contracts/catalog.js";
import { SEARCH_TYPES } from "../shared/contracts/catalog.js";
import { requireAuth } from "../shared/security/require-auth.js";

interface CatalogSearchQuery {
  q: string;
  type?: SearchType;
}

export const catalogRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Querystring: CatalogSearchQuery }>(
    "/search",
    {
      preHandler: requireAuth,

      schema: {
        querystring: {
          type: "object",
          required: ["q"],
          additionalProperties: false,
          properties: {
            q: {
              type: "string",
              minLength: 1,
              maxLength: 300,
              pattern: "\\S",
            },
            type: {
              type: "string",
              enum: [...SEARCH_TYPES],
            },
          },
        },
      },
    },
    async (request) => {
      const controller = request.diScope.resolve(
        "catalogController",
      );

      return controller.search(request);
    },
  );
};
