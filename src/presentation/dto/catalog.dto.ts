/**
 * HTTP-контракты музыкального каталога LINER.
 * Описывают параметры входящих HTTP-запросов
 * для поиска музыкального контента.
 */

import type { SearchType } from "../../application/dto/catalog.dto.js";

// Параметры HTTP-запроса поиска в каталоге.
export interface CatalogSearchQuery {
  q: string;
  type?: SearchType;
}