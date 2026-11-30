/**
 * Unit-тесты LyricsService.
 * Проверяют контракт Lyrics API, поддерживаемые форматы,
 * передачу метаданных и обработку ошибок.
 */

import { AxiosError, type AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";

import { createLyricsService } from "../../../src/services/lyrics.service.js";
import type { LyricsContent, LyricsResolveResponse } from "../../../src/shared/contracts/lyrics.js";

function createTestService(payload: LyricsResolveResponse) {
  const get = vi.fn().mockResolvedValue({
    data: payload,
  });

  const service = createLyricsService({ get } as unknown as AxiosInstance);

  return { get, service };
}

describe("LyricsService contracts", () => {
  const formats = [
    {
      format: "plain",
      content: "Example lyrics",
      syncLevel: "plain",
      contentKind: "plain",
    },
    {
      format: "lrc",
      content: "[00:01.00] Example lyrics",
      syncLevel: "line_level",
      contentKind: "line_synced",
    },
    {
      format: "ttml",
      content: "<tt><body>Example lyrics</body></tt>",
      syncLevel: "word_level",
      contentKind: "word_synced",
    },
    {
      format: "qrc",
      content: "Example QRC content",
      syncLevel: "syllable_level",
      contentKind: "syllable_synced",
    },
    {
      format: "richsync",
      content: '{"lines":[]}',
      syncLevel: "word_level",
      contentKind: "word_synced",
    },
  ] satisfies LyricsContent[];

  it.each(formats)("preserves $format lyrics without transformation", async (lyrics) => {
    const payload: LyricsResolveResponse = {
      trackId: "XkIztstvRKc",
      cached: false,
      lyrics,
    };

    const { service } = createTestService(payload);

    const result = await service.resolve("XkIztstvRKc", "user-123");

    expect(result).toEqual(payload);
    expect(result.lyrics).toEqual(lyrics);
  });

  it("passes metadata and authenticated user ID", async () => {
    const payload: LyricsResolveResponse = {
      trackId: "XkIztstvRKc",
      cached: true,
      lyrics: {
        format: "lrc",
        content: "[00:01.00] Test",
        syncLevel: "line_level",
        contentKind: "line_synced",
      },
    };

    const { get, service } = createTestService(payload);

    const result = await service.resolve("XkIztstvRKc", "user-123", {
      title: "Whiskey in the Jar",
      artist: "Metallica",
      durationMs: 400000,
    });

    expect(get).toHaveBeenCalledWith(
      "/v1/tracks/XkIztstvRKc/lyrics/resolve",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-liner-user-id": "user-123",
        }),
        params: {
          title: "Whiskey in the Jar",
          artist: "Metallica",
          durationMs: 400000,
        },
      }),
    );

    expect(result.cached).toBe(true);
  });

  it("preserves optional matchedTrack metadata", async () => {
    const payload: LyricsResolveResponse = {
      trackId: "XkIztstvRKc",
      cached: false,
      lyrics: {
        format: "ttml",
        content: "<tt />",
        syncLevel: "word_level",
        contentKind: "word_synced",
        matchedTrack: {
          title: "Whiskey in the Jar",
          artists: ["Metallica"],
          durationMs: 400000,
        },
      },
    };

    const { service } = createTestService(payload);

    const result = await service.resolve("XkIztstvRKc", "user-123");

    expect(result.lyrics.matchedTrack).toEqual({
      title: "Whiskey in the Jar",
      artists: ["Metallica"],
      durationMs: 400000,
    });
  });

  it("converts LYRICS_NOT_FOUND into AppError", async () => {
    const error = Object.assign(new AxiosError("Not Found"), {
      response: {
        status: 404,
        data: {
          code: "LYRICS_NOT_FOUND",
        },
      },
    });

    const get = vi.fn().mockRejectedValue(error);

    const service = createLyricsService({ get } as unknown as AxiosInstance);

    await expect(service.resolve("XkIztstvRKc", "user-123")).rejects.toMatchObject({
      statusCode: 404,
      code: "LYRICS_NOT_FOUND",
    });
  });

  it("propagates unexpected upstream errors", async () => {
    const error = new Error("Lyrics unavailable");

    const get = vi.fn().mockRejectedValue(error);

    const service = createLyricsService({ get } as unknown as AxiosInstance);

    await expect(service.resolve("XkIztstvRKc", "user-123")).rejects.toBe(error);
  });
});
