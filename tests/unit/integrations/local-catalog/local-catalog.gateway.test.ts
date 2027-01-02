//Проверяет интеграцию внутреннего каталога с Web Backend.

import { describe, expect, it, vi } from "vitest";

import { createLocalCatalogGateway } from "../../../../src/infrastructure/integrations/local-catalog/local-catalog.gateway.js";

import type { CatalogService } from "../../../../src/infrastructure/integrations/local-catalog/modules/catalog/catalog.service.js";

import {
  NotFoundError,
  ServiceUnavailableError,
} from "../../../../src/infrastructure/integrations/local-catalog/platform/shared/errors.js";

import { UpstreamError } from "../../../../src/application/errors/upstream.error.js";

function setup() {
  const search = vi.fn<CatalogService["search"]>();
  const track = vi.fn<CatalogService["track"]>();

  const checkRateLimit = vi
    .fn<(userId: string) => Promise<void>>()
    .mockResolvedValue(undefined);

  const gateway = createLocalCatalogGateway(
    { search, track },
    checkRateLimit,
  );

  return { gateway, search, track, checkRateLimit };
}

describe("LocalCatalogGateway", () => {
  it("passes search parameters to local catalog", async () => {
    const { gateway, search } = setup();

    search.mockResolvedValue({ items: [] });

    await gateway.search("Metallica", "track", "user-1");

    expect(search).toHaveBeenCalledWith({
      q: "Metallica",
      type: "track",
    });
  });

  it("checks user rate limit before search", async () => {
    const { gateway, search, checkRateLimit } = setup();

    search.mockResolvedValue({ items: [] });

    await gateway.search("Metallica", "all", "user-1");

    expect(checkRateLimit).toHaveBeenCalledWith("user-1");
    expect(checkRateLimit).toHaveBeenCalledBefore(search);
  });

  it("returns empty search results", async () => {
    const { gateway, search } = setup();

    search.mockResolvedValue({ items: [] });

    await expect(
      gateway.search("Unknown", "all", "user-1"),
    ).resolves.toEqual({ items: [] });
  });

  it("maps tracks with nullable metadata", async () => {
    const { gateway, search } = setup();

    search.mockResolvedValue({
      items: [
        {
          type: "track",
          id: "sc:123456",
          title: "Track",
          artists: [{ id: null, name: "Artist" }],
          durationMs: null,
        },
      ],
    });

    await expect(
      gateway.search("Track", "track", "user-1"),
    ).resolves.toEqual({
      items: [
        {
          type: "track",
          id: "sc:123456",
          title: "Track",
          artists: [{ name: "Artist" }],
        },
      ],
    });
  });

  it("maps artists, albums and playlists", async () => {
    const { gateway, search } = setup();

    search.mockResolvedValue({
      items: [
        {
          type: "artist",
          id: "artist-1",
          name: "Artist",
        },
        {
          type: "album",
          id: "album-1",
          title: "Album",
          artists: [{ id: "artist-1", name: "Artist" }],
          year: 2020,
        },
        {
          type: "playlist",
          id: "playlist-1",
          title: "Playlist",
          author: "Author",
        },
      ],
    });

    const result = await gateway.search(
      "Music",
      "all",
      "user-1",
    );

    expect(result.items).toHaveLength(3);
    expect(result.items.map((item) => item.type)).toEqual([
      "artist",
      "album",
      "playlist",
    ]);
  });

  it("gets track metadata by id", async () => {
    const { gateway, track, checkRateLimit } = setup();

    track.mockResolvedValue({
      id: "sc:123456",
      title: "Track",
      artists: [{ id: "artist-1", name: "Artist" }],
      durationMs: 180000,
    });

    const result = await gateway.getTrackById(
      "sc:123456",
      "user-1",
    );

    expect(checkRateLimit).toHaveBeenCalledWith("user-1");
    expect(checkRateLimit).toHaveBeenCalledBefore(track);
    expect(track).toHaveBeenCalledWith("sc:123456");
    expect(result.id).toBe("sc:123456");
    expect(result.durationMs).toBe(180000);
  });

  it("maps missing track to TRACK_NOT_FOUND", async () => {
    const { gateway, track } = setup();

    track.mockRejectedValue(
      new NotFoundError("Track not found", "TRACK_NOT_FOUND"),
    );

    await expect(
      gateway.getTrackById("sc:123456", "user-1"),
    ).rejects.toMatchObject({
      code: "TRACK_NOT_FOUND",
    });
  });

  it("maps unavailable catalog to UPSTREAM_ERROR", async () => {
    const { gateway, search } = setup();

    search.mockRejectedValue(
      new ServiceUnavailableError(
        "Catalog unavailable",
        "CATALOG_UNAVAILABLE",
      ),
    );

    await expect(
      gateway.search("Music", "all", "user-1"),
    ).rejects.toMatchObject({
      code: "UPSTREAM_ERROR",
    });
  });

  it("blocks search when rate limit is exceeded", async () => {
    const { gateway, search, checkRateLimit } = setup();

    checkRateLimit.mockRejectedValue(
      new UpstreamError("Too many requests", "RATE_LIMITED", "30"),
    );

    await expect(
      gateway.search("Music", "all", "user-1"),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfter: "30",
    });

    expect(search).not.toHaveBeenCalled();
  });

  it("blocks track lookup when rate limit is exceeded", async () => {
    const { gateway, track, checkRateLimit } = setup();

    checkRateLimit.mockRejectedValue(
      new UpstreamError("Too many requests", "RATE_LIMITED", "30"),
    );

    await expect(
      gateway.getTrackById("sc:123456", "user-1"),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });

    expect(track).not.toHaveBeenCalled();
  });

  it("preserves unexpected errors", async () => {
    const { gateway, search } = setup();

    const error = new Error("Unexpected error");

    search.mockRejectedValue(error);

    await expect(
      gateway.search("Music", "all", "user-1"),
    ).rejects.toBe(error);
  });
});