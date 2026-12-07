/**
 * HTTP-маршруты музыкального каталога LINER.
 *
 * Проверяют JWT пользователя, валидируют параметры поиска
 * и передают запрос в CatalogController.
 *
 * Получают контроллер и middleware авторизации извне.
 */

import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type { CatalogSearchQuery } from "../dto/catalog.dto.js";
import { SEARCH_TYPES } from "../../application/dto/catalog.dto.js";

import type { CatalogController } from "../controllers/catalog.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

// Зависимости, необходимые маршрутам каталога.
interface CatalogRoutesOptions {
  requireAuth: RequireAuth;

  getCatalogController: (
    request: FastifyRequest,
  ) => Pick<CatalogController, "search">;
}

export const catalogRoutes: FastifyPluginAsync<
  CatalogRoutesOptions
> = async (app, options) => {
  app.get<{ Querystring: CatalogSearchQuery }>(
    "/search",
    {
      preHandler: options.requireAuth,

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
      const controller =
        options.getCatalogController(request);

      return controller.search(request);
    },
  );
};