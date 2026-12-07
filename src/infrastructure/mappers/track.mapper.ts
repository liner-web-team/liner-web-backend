/**
 * Преобразует данные трека из внешнего Catalog API
 * во внутреннюю доменную сущность Track.
 */

import type { Track } from "../../domain/entities/track.entity.js";
import type { ApiTrack } from "../integrations/liner/dto/track.api.dto.js";

export function mapCatalogTrack(dto: ApiTrack): Track {
  return {
    id: dto.id,
    title: dto.title,

    artists: dto.artists.map((artist) => ({
      name: artist.name,
      ...(artist.id != null && { id: artist.id }),
    })),

    ...(dto.durationMs != null && {
      durationMs: dto.durationMs,
    }),

    ...(dto.album != null && {
      album: dto.album,
    }),

    ...(dto.cover != null && {
      cover: dto.cover,
    }),

    ...(dto.explicit !== undefined && {
      explicit: dto.explicit,
    }),
  };
}