//Адаптер внутреннего музыкального каталога LINER.

import type { CatalogGateway } from "../../../application/interfaces/integrations/catalog-gateway.interface.js";
import type { SearchResult } from "../../../application/dto/catalog.dto.js";
import type { Track } from "../../../domain/entities/track.entity.js";
import type { Cover } from "../../../domain/models/cover.js";

import type { CatalogService } from "./modules/catalog/catalog.service.js";
import type { SearchItem } from "./modules/catalog/catalog.schemas.js";

import type {
  Track as LocalTrack,
  Cover as LocalCover,
} from "./platform/tracks/track-schema.js";

import {
  NotFoundError,
  ServiceUnavailableError,
} from "./platform/shared/errors.js";

import { UpstreamError } from "../../../application/errors/upstream.error.js";
import { mapCatalogTrack } from "../../mappers/track.mapper.js";

//Преобразует обложку в доменную модель.
function mapCover(cover?: LocalCover): Cover | undefined {
  if (
    !cover ||
    cover.width === null ||
    cover.height === null
  ) {
    return undefined;
  }

  return {
    url: cover.url,
    width: cover.width,
    height: cover.height,
  };
}

//Преобразует трек внутреннего каталога.
function mapLocalTrack(track: LocalTrack): Track {
  const { cover: rawCover, ...data } = track;
  const cover = mapCover(rawCover);

  return mapCatalogTrack({
    ...data,
    ...(cover !== undefined && { cover }),
  });
}

//Преобразует результаты поиска в прикладной контракт.
function mapSearchItem(item: SearchItem): SearchResult {
  const cover = mapCover(item.cover);
  const artwork = cover !== undefined ? { cover } : {};

  switch (item.type) {
    case "track":
      return {
        ...mapLocalTrack(item),
        type: "track",
      };

    case "artist":
      return {
        type: "artist",
        id: item.id,
        name: item.name,
        ...artwork,
      };

    case "album":
      return {
        type: "album",
        id: item.id,
        title: item.title,
        artists: item.artists.flatMap((artist) =>
          artist.id === null
            ? []
            : [{ id: artist.id, name: artist.name }],
        ),
        ...(item.year !== undefined && {
          year: item.year,
        }),
        ...artwork,
      };

    case "playlist":
      return {
        type: "playlist",
        id: item.id,
        title: item.title,
        ...(item.author !== undefined && {
          author: item.author,
        }),
        ...artwork,
      };
  }
}

//Преобразует ошибки внутреннего каталога.
function mapCatalogError(error: unknown): unknown {
  if (
    error instanceof NotFoundError &&
    error.code === "TRACK_NOT_FOUND"
  ) {
    return new UpstreamError(
      "Track not found in catalog",
      "TRACK_NOT_FOUND",
    );
  }

  if (error instanceof ServiceUnavailableError) {
    return new UpstreamError(
      "Upstream service unavailable",
      "UPSTREAM_ERROR",
    );
  }

  return error;
}

//Создаёт шлюз локального музыкального каталога.
export function createLocalCatalogGateway(
  catalog: Pick<CatalogService, "search" | "track">,
  checkRateLimit: (userId: string) => Promise<void>,
): CatalogGateway {
  return {
    //Выполняет поиск с учётом пользовательского лимита.
    async search(query, type, userId) {
      await checkRateLimit(userId);

      try {
        const response = await catalog.search({
          q: query,
          type,
        });

        return {
          items: response.items.map(mapSearchItem),
        };
      } catch (error) {
        throw mapCatalogError(error);
      }
    },

    //Получает метаданные трека с учётом пользовательского лимита.
    async getTrackById(trackId, userId) {
      await checkRateLimit(userId);

      try {
        const track = await catalog.track(trackId);

        return mapLocalTrack(track);
      } catch (error) {
        throw mapCatalogError(error);
      }
    },
  };
}