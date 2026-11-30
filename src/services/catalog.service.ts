
/**
 * Сервис музыкального каталога LINER.
 * Получает данные Catalog API и преобразует треки
 * во внутреннюю модель приложения.
 */

import type { AxiosInstance } from "axios";

import type {
  ApiSearchItem,
  SearchResponse,
  SearchResult,
  SearchType,
} from "../shared/contracts/catalog.js";

import { createLinerRequestConfig } from "../integrations/liner/request-context.js";
import { mapCatalogTrack } from "../mappers/track.mapper.js";

export function createCatalogService(catalogClient: AxiosInstance) {
  return {
    async search(
      query: string,
      type: SearchType,
      userId: string,
    ): Promise<SearchResponse> {
      const response = await catalogClient.get<{
        items: ApiSearchItem[];
      }>("/v1/catalog/search", {
        ...createLinerRequestConfig(userId),
        params: {
          q: query,
          type,
        },
      });

      return {
        items: response.data.items.map(
          (item): SearchResult => {
            if (item.type !== "track") {
              return item;
            }

            return {
              ...mapCatalogTrack(item),
              type: "track",
              ...(item.viewer !== undefined && {
                viewer: item.viewer,
              }),
            };
          },
        ),
      };
    },
  };
}
