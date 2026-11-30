
//Преобразует данные трека из Catalog API во внутреннюю модель LINER.
import type { ApiTrack, Track } from "../shared/contracts/track.js";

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
