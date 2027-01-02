// Проверяет прикладной сервис получения текстов песен
// независимо от инфраструктурных реализаций.

import { describe, expect, it, vi } from "vitest";

import { createLyricsService } from "../../../src/infrastructure/services/lyrics.service.js";

import type { LyricsGateway } from "../../../src/application/interfaces/integrations/lyrics-gateway.interface.js";

import type { LyricsResolveResponse } from "../../../src/application/dto/lyrics.dto.js";

import { LyricsError } from "../../../src/application/errors/lyrics.error.js";
import { UpstreamError } from "../../../src/application/errors/upstream.error.js";

describe("LyricsService", () => {
  const response: LyricsResolveResponse = {
    trackId: "XkIztstvRKc",
    cached: false,
    lyrics: {
      format: "plain",
      content: "Example lyrics",
      syncLevel: "plain",
      contentKind: "plain",
    },
  };

  it("passes track ID, user ID and metadata to LyricsGateway", async () => {
    const resolve = vi
      .fn<LyricsGateway["resolve"]>()
      .mockResolvedValue(response);

    const gateway: LyricsGateway = { resolve };

    const service = createLyricsService(gateway);

    const metadata = {
      title: "Whiskey in the Jar",
      artist: "Metallica",
      durationMs: 400000,
    };

    await service.resolve(
      "XkIztstvRKc",
      "user-123",
      metadata,
    );

    expect(resolve).toHaveBeenCalledTimes(1);

    expect(resolve).toHaveBeenCalledWith(
      "XkIztstvRKc",
      "user-123",
      metadata,
    );
  });

  it("passes empty metadata by default", async () => {
    const resolve = vi
      .fn<LyricsGateway["resolve"]>()
      .mockResolvedValue(response);

    const gateway: LyricsGateway = { resolve };

    const service = createLyricsService(gateway);

    await service.resolve("XkIztstvRKc", "user-123");

    expect(resolve).toHaveBeenCalledWith(
      "XkIztstvRKc",
      "user-123",
      {},
    );
  });

  it("returns the result received from LyricsGateway", async () => {
    const resolve = vi
      .fn<LyricsGateway["resolve"]>()
      .mockResolvedValue(response);

    const gateway: LyricsGateway = { resolve };

    const service = createLyricsService(gateway);

    const result = await service.resolve(
      "XkIztstvRKc",
      "user-123",
    );

    expect(result).toBe(response);
  });

  it("propagates LyricsError from LyricsGateway", async () => {
    const error = new LyricsError(
      "Lyrics not found",
      "LYRICS_NOT_FOUND",
    );

    const resolve = vi
      .fn<LyricsGateway["resolve"]>()
      .mockRejectedValue(error);

    const gateway: LyricsGateway = { resolve };

    const service = createLyricsService(gateway);

    await expect(
      service.resolve("XkIztstvRKc", "user-123"),
    ).rejects.toBe(error);
  });

  it("propagates UpstreamError from LyricsGateway", async () => {
    const error = new UpstreamError(
      "Upstream service timed out",
      "UPSTREAM_TIMEOUT",
    );

    const resolve = vi
      .fn<LyricsGateway["resolve"]>()
      .mockRejectedValue(error);

    const gateway: LyricsGateway = { resolve };

    const service = createLyricsService(gateway);

    await expect(
      service.resolve("XkIztstvRKc", "user-123"),
    ).rejects.toBe(error);
  });
});