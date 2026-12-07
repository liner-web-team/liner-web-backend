/**
 * Прикладной сервис поиска
 * в музыкальном каталоге LINER.
 */

import type { CatalogGateway } from "../interfaces/integrations/catalog-gateway.interface.js";

import type {
  SearchResponse,
  SearchType,
} from "../dto/catalog.dto.js";

export function createCatalogService(
  catalogGateway: CatalogGateway,
) {
  return {
    async search(
      query: string,
      type: SearchType,
      userId: string,
    ): Promise<SearchResponse> {
      return catalogGateway.search(query, type, userId);
    },
  };
}