
/**
 * Сервис взаимодействия с музыкальным каталогом LINER.
 * Выполняет поиск через Catalog API и передаёт подтверждённый
 * идентификатор пользователя отдельно для каждого HTTP-запроса.
 */

import type { AxiosInstance } from "axios";

import type {
  SearchResponse,
  SearchType,
} from "../shared/contracts/catalog.js";

import { createLinerRequestConfig } from "../integrations/liner/request-context.js";

export function createCatalogService(catalogClient: AxiosInstance) {
  return {
    async search(
      query: string,
      type: SearchType,
      userId: string,
    ): Promise<SearchResponse> {
      const response = await catalogClient.get<SearchResponse>(
        "/v1/catalog/search",
        {
          ...createLinerRequestConfig(userId),
          params: {
            q: query,
            type,
          },
        },
      );

      return response.data;
    },
  };
}
