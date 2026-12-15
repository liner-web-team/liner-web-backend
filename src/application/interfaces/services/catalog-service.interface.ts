
//Контракт сервиса поиска в музыкальном каталоге LINER.

import type {
  SearchResponse,
  SearchType,
} from "../../dto/catalog.dto.js";

export interface CatalogService {
  //Выполняет поиск в музыкальном каталоге.
  search(
    query: string,
    type: SearchType,
    userId: string,
  ): Promise<SearchResponse>;
}
