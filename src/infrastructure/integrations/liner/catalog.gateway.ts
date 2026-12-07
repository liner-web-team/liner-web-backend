/**
 * Инфраструктурная реализация взаимодействия
 * с музыкальным каталогом LINER через Axios.
 */

import type { AxiosInstance } from "axios";

import type { CatalogGateway } from "../../../application/interfaces/integrations/catalog-gateway.interface.js";

import type { SearchResult } from "../../../application/dto/catalog.dto.js";

import type { ApiSearchResponse } from "./dto/catalog.api.dto.js";

import { createLinerRequestConfig } from "./request-context.js";
import { mapCatalogTrack } from "../../mappers/track.mapper.js";
import { mapUpstreamError } from "./upstream-error.mapper.js";

export function createCatalogGateway(
  catalogClient: AxiosInstance,
): CatalogGateway {
  return {
    async search(query, type, userId) {
      try {
        const response =
          await catalogClient.get<ApiSearchResponse>(
            "/v1/catalog/search",
            {
              ...createLinerRequestConfig(userId),
              params: {
                q: query,
                type,
              },
            },
          );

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
      } catch (error: unknown) {
        throw mapUpstreamError(error);
      }
    },
  };
}