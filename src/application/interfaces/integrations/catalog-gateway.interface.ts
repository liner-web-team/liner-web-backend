/**
 * Контракт взаимодействия приложения
 * с музыкальным каталогом LINER.
 */

import type {
  SearchResponse,
  SearchType,
} from "../../dto/catalog.dto.js";

import type { Track } from "../../../domain/entities/track.entity.js";

export interface CatalogGateway {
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