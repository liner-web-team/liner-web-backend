/**
 * Проверяет преобразование данных Catalog API
 * во внутреннюю доменную сущность Track.
 */

import { describe, expect, it } from "vitest";

import { mapCatalogTrack } from "../../../src/infrastructure/mappers/track.mapper.js";
import type { ApiTrack } from "../../../src/infrastructure/integrations/liner/dto/track.api.dto.js";

describe("TrackMapper", () => {
  it("removes null values without inventing defaults", () => {
    const dto: ApiTrack = {
      id: "XkIztstvRKc",
      title: "Whiskey in the Jar",
      artists: [{ id: null, name: "Metallica" }],
      durationMs: null,
      album: null,
      cover: null,
      explicit: false,
    };

    expect(mapCatalogTrack(dto)).toEqual({
      id: "XkIztstvRKc",
      title: "Whiskey in the Jar",
      artists: [{ name: "Metallica" }],
      explicit: false,
    });
  });

  it("preserves available track data", () => {
    const dto: ApiTrack = {
      id: "track-123",
      title: "Test Track",
      artists: [{ id: "artist-123", name: "Test Artist" }],
      durationMs: 240000,
      album: { id: "album-123", title: "Test Album" },
      cover: {
        url: "https://example.com/cover.jpg",
        width: 500,
        height: 500,
      },
      explicit: true,
    };

    expect(mapCatalogTrack(dto)).toEqual({
      id: dto.id,
      title: dto.title,
      artists: dto.artists,
      durationMs: dto.durationMs,
      album: dto.album,
      cover: dto.cover,
      explicit: true,
    });
  });
});