
/**
 * Unit-тесты CatalogService:
 * запрос к Catalog API, преобразование треков,
 * обработка результатов поиска и ошибок.
 */

import type { AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";

import { createCatalogGateway } from "../../../../src/infrastructure/integrations/liner/catalog.gateway.js";

function createTestService(data: unknown) {
  const get = vi.fn().mockResolvedValue({ data });

  const catalogClient = {
    get,
  } as unknown as AxiosInstance;

  return {
    get,
    service: createCatalogGateway(catalogClient),
  };
}

describe("CatalogService", () => {
  it("maps null fields and preserves viewer data", async () => {
    const { get, service } = createTestService({
      items: [
        {
          type: "track",
          id: "track-123",
          title: "Test Track",
          artists: [{ id: null, name: "Test Artist" }],
          durationMs: null,
          album: null,
          cover: null,
          explicit: false,
          viewer: { liked: true },
        },
      ],
    });

    const result = await service.search(
      "Test",
      "track",
      "user-123",
    );

    expect(get).toHaveBeenCalledWith(
      "/v1/catalog/search",
      expect.objectContaining({
        params: {
          q: "Test",
          type: "track",
        },
      }),
    );

    expect(result).toEqual({
      items: [
        {
          type: "track",
          id: "track-123",
          title: "Test Track",
          artists: [{ name: "Test Artist" }],
          explicit: false,
          viewer: { liked: true },
        },
      ],
    });
  });

  it("preserves available track metadata", async () => {
    const { service } = createTestService({
      items: [
        {
          type: "track",
          id: "track-456",
          title: "Another Track",
          artists: [
            { id: "artist-456", name: "Artist" },
          ],
          durationMs: 240000,
          album: {
            id: "album-456",
            title: "Album",
          },
          cover: {
            url: "https://example.com/cover.jpg",
            width: 500,
            height: 500,
          },
          explicit: true,
          viewer: { liked: false },
        },
      ],
    });

    const result = await service.search(
      "Another",
      "track",
      "user-123",
    );

    expect(result.items[0]).toEqual({
      type: "track",
      id: "track-456",
      title: "Another Track",
      artists: [
        { id: "artist-456", name: "Artist" },
      ],
      durationMs: 240000,
      album: {
        id: "album-456",
        title: "Album",
      },
      cover: {
        url: "https://example.com/cover.jpg",
        width: 500,
        height: 500,
      },
      explicit: true,
      viewer: { liked: false },
    });
  });

  it("handles missing optional fields", async () => {
    const { service } = createTestService({
      items: [
        {
          type: "track",
          id: "track-789",
          title: "Minimal Track",
          artists: [
            { id: null, name: "Unknown Artist" },
          ],
        },
      ],
    });

    const result = await service.search(
      "Minimal",
      "track",
      "user-123",
    );

    expect(result.items[0]).toEqual({
      type: "track",
      id: "track-789",
      title: "Minimal Track",
      artists: [{ name: "Unknown Artist" }],
    });
  });

  it("preserves non-track search results", async () => {
    const items = [
      {
        type: "artist",
        id: "artist-1",
        name: "Artist",
      },
      {
        type: "album",
        id: "album-1",
        title: "Album",
        artists: [],
      },
      {
        type: "playlist",
        id: "playlist-1",
        title: "Playlist",
      },
    ];

    const { service } = createTestService({ items });

    const result = await service.search(
      "Music",
      "all",
      "user-123",
    );

    expect(result.items).toEqual(items);
  });

  it("returns an empty array when no results exist", async () => {
    const { service } = createTestService({
      items: [],
    });

    const result = await service.search(
      "Nothing",
      "all",
      "user-123",
    );

    expect(result).toEqual({
      items: [],
    });
  });

  it("propagates upstream errors", async () => {
    const error = new Error("Catalog unavailable");

    const get = vi.fn().mockRejectedValue(error);

    const catalogClient = {
      get,
    } as unknown as AxiosInstance;

    const service = createCatalogGateway(catalogClient);

    await expect(
      service.search("Test", "track", "user-123"),
    ).rejects.toBe(error);
  });

  it("does not mutate the original API response", async () => {
    const originalItem = {
      type: "track",
      id: "track-original",
      title: "Original Track",
      artists: [{ id: null, name: "Artist" }],
      durationMs: null,
      album: null,
    };

    const { service } = createTestService({
      items: [originalItem],
    });

    await service.search(
      "Original",
      "track",
      "user-123",
    );

    expect(originalItem).toEqual({
      type: "track",
      id: "track-original",
      title: "Original Track",
      artists: [{ id: null, name: "Artist" }],
      durationMs: null,
      album: null,
    });
  });
});
