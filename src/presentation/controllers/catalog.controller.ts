/**
 * Контроллер музыкального каталога LINER.
 * Принимает HTTP-запросы, получает подтверждённый userId
 * и передаёт параметры поиска в CatalogService.
 */

import type { FastifyRequest } from "fastify";

import type { CatalogSearchQuery } from "../dto/catalog.dto.js";

import type { createCatalogService } from "../../application/services/catalog.service.js";

import { AppError } from "../errors/app-error.js";

// Зависимости, необходимые контроллеру каталога.
interface CatalogControllerDependencies {
  catalogService: Pick<
    ReturnType<typeof createCatalogService>,
    "search"
  >;
}

export class CatalogController {
  constructor(
    private readonly dependencies: CatalogControllerDependencies,
  ) {}

  async search(
    request: FastifyRequest<{
      Querystring: CatalogSearchQuery;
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

    const { q, type = "all" } = request.query;

    return this.dependencies.catalogService.search(
      q,
      type,
      userId,
    );
  }
}