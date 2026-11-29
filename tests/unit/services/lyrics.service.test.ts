
/**
 * Unit-тесты LyricsService.
 * Проверяют передачу метаданных, успешный ответ
 * и обработку ошибок Lyrics API.
 */

import { AxiosError, type AxiosInstance } from "axios";
import { describe, expect, it, vi } from "vitest";

import { createLyricsService } from "../../../src/services/lyrics.service.js";

describe("LyricsService", () => {
  it("передаёт ID и метаданные трека в Lyrics API", async () => {
    const get = vi.fn().mockResolvedValue({
      data: {
        trackId: "XkIztstvRKc",
        cached: false,
        lyrics: {
          syncLevel: "word_level",
          contentKind: "word_synced",
        },
      },
    });

    const service = createLyricsService(
      { get } as unknown as AxiosInstance,
    );

    const result = await service.resolve(
      "XkIztstvRKc",
      "test-user",
      {
        title: "Whiskey in the Jar",
        artist: "Metallica",
        durationMs: 400000,
      },
    );

    expect(get).toHaveBeenCalledWith(
      "/v1/tracks/XkIztstvRKc/lyrics/resolve",
      expect.objectContaining({
        params: {
          title: "Whiskey in the Jar",
          artist: "Metallica",
          durationMs: 400000,
        },
      }),
    );

    expect(result.lyrics).toMatchObject({
      syncLevel: "word_level",
      contentKind: "word_synced",
    });
  });

  it("преобразует LYRICS_NOT_FOUND в AppError", async () => {
    const error = Object.assign(
      new AxiosError("Not Found"),
      {
        response: {
          status: 404,
          data: { code: "LYRICS_NOT_FOUND" },
        },
      },
    );

    const get = vi.fn().mockRejectedValue(error);

    const service = createLyricsService(
      { get } as unknown as AxiosInstance,
    );

    await expect(
      service.resolve("XkIztstvRKc", "test-user"),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "LYRICS_NOT_FOUND",
    });
  });

  it("передаёт остальные ошибки без изменений", async () => {
    const error = new Error("Lyrics API unavailable");

    const get = vi.fn().mockRejectedValue(error);

    const service = createLyricsService(
      { get } as unknown as AxiosInstance,
    );

    await expect(
      service.resolve("XkIztstvRKc", "test-user"),
    ).rejects.toBe(error);
  });
});
