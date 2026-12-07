/**
 * Контракт взаимодействия приложения
 * с музыкальным каталогом LINER.
 */

import type {
  SearchResponse,
  SearchType,
} from "../../dto/catalog.dto.js";

export interface CatalogGateway {
  search(
    query: string,
    type: SearchType,
    userId: string,
  ): Promise<SearchResponse>;
}