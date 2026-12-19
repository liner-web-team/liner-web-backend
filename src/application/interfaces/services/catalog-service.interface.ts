
//Контракт сервиса поиска в музыкальном каталоге LINER.

import type {
  SearchResponse,
  SearchType,
} from "../../dto/catalog.dto.js";
import type { Track } from "../../../domain/entities/track.entity.js";

export interface CatalogService {
  //Выполняет поиск в музыкальном каталоге.
  search(
    query: string,
    type: SearchType,
    userId: string,
  ): Promise<SearchResponse>;

  getTrackById(
    trackId: string,
    userId: string,
  ): Promise<Track>;
}
