
//HTTP-контроллер музыкального каталога LINER.

import type { FastifyRequest } from "fastify";

import type { CatalogSearchQuery } from "../dto/catalog.dto.js";

import type { CatalogService } from "../../application/interfaces/services/catalog-service.interface.js";

import { AppError } from "../errors/app-error.js";

//Зависимости, необходимые контроллеру каталога.
interface CatalogControllerDependencies {
  catalogService: Pick<CatalogService, "search">;
}

export class CatalogController {
  constructor(
    private readonly dependencies: CatalogControllerDependencies,
  ) {}

  //Обрабатывает HTTP-запрос поиска музыки.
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
