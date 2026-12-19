/**
 * Инфраструктурная реализация взаимодействия
 * с музыкальным каталогом LINER через Axios.
 */

import type { AxiosInstance } from "axios";

import type { CatalogGateway } from "../../../application/interfaces/integrations/catalog-gateway.interface.js";

import type { SearchResult } from "../../../application/dto/catalog.dto.js";

import type {
  ApiSearchResponse,
  ApiCatalogTrackDetails,
} from "./dto/catalog.api.dto.js";

import { createLinerRequestConfig } from "./request-context.js";
import { mapCatalogTrack } from "../../mappers/track.mapper.js";
import { mapUpstreamError } from "./upstream-error.mapper.js";
import { isAxiosError } from "axios";

import { UpstreamError } from "../../../application/errors/upstream.error.js";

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
    // Получает метаданные композиции по её идентификатору.
    async getTrackById(trackId, userId) {
      try {
        const response =
          await catalogClient.get<ApiCatalogTrackDetails>(
            `/v1/catalog/tracks/${encodeURIComponent(trackId)}`,
            createLinerRequestConfig(userId),
          );

        return mapCatalogTrack(response.data);
      } catch (error) {
        // Обрабатываем отсутствие композиции в каталоге.
        if (
          isAxiosError(error) &&
          error.response?.status === 404
        ) {
          throw new UpstreamError(
            "Track not found in catalog",
            "TRACK_NOT_FOUND",
          );
        }

        // Остальные ошибки обрабатываем общим маппером.
        throw mapUpstreamError(error);
      }
    },
  };
}