
/**
 * Контроллер музыкального каталога LINER.
 * Принимает HTTP-запросы, получает подтверждённый userId
 * и передаёт параметры поиска в CatalogService.
 */

import type { FastifyRequest } from "fastify";

import type { AppDependencies } from "../composition/container.js";
import type { SearchType } from "../shared/contracts/catalog.js";

import { AppError } from "../shared/errors/app-error.js";

interface CatalogSearchQuery {
  q: string;
  type?: SearchType;
}

export class CatalogController {
  constructor(
    private readonly dependencies: Pick<
      AppDependencies,
      "catalogService"
    >,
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
