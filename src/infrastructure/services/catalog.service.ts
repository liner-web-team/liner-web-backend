// Сервис поиска и получения композиций
// из музыкального каталога LINER.

import type { CatalogService } from "../../application/interfaces/services/catalog-service.interface.js";

import type { CatalogGateway } from "../../application/interfaces/integrations/catalog-gateway.interface.js";

import type {
  SearchResponse,
  SearchType,
} from "../../application/dto/catalog.dto.js";

export function createCatalogService(
  catalogGateway: CatalogGateway,
): CatalogService {
  return {
    // Выполняет поиск в музыкальном каталоге.
    async search(
      query: string,
      type: SearchType,
      userId: string,
    ): Promise<SearchResponse> {
      return catalogGateway.search(query, type, userId);
    },

    // Получает метаданные композиции по идентификатору.
    async getTrackById(trackId, userId) {
      return catalogGateway.getTrackById(trackId, userId);
    },
  };
}