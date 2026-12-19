/**
 * Интеграционные тесты централизованного обработчика ошибок.
 * Проверяют преобразование прикладных ошибок в HTTP-ответы,
 * безопасность ответов и логирование.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Writable } from "node:stream";

import { buildApp } from "../../src/app.js";
import { AppError } from "../../src/presentation/errors/app-error.js";
import { UpstreamError } from "../../src/application/errors/upstream.error.js";
import { LyricsError } from "../../src/application/errors/lyrics.error.js";

import { PlaybackTrackMismatchError, InvalidPlaybackEventError, PlaybackEventConflictError } from "../../src/application/errors/playback.error.js";

let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

describe("Error Handler", () => {
  it("returns 400 for AppError", async () => {
    app.get("/test/app-error", async () => {
      throw new AppError("Invalid request", 400, "INVALID_REQUEST");
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/app-error",
    });

    expect(response.statusCode).toBe(400);

    expect(response.json()).toEqual({
      statusCode: 400,
      code: "INVALID_REQUEST",
      message: "Invalid request",
    });
  });

  it("returns safe 500 for unexpected errors", async () => {
    app.get("/test/internal-error", async () => {
      throw new Error("Internal failure details");
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/internal-error",
    });

    expect(response.statusCode).toBe(500);

    expect(response.json()).toEqual({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
    });
  });

  it("logs unexpected errors with Pino", async () => {
    const logLines: string[] = [];

    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });

    const loggingApp = buildApp({
      logger: {
        level: "info",
        stream,
      },
    });

    try {
      loggingApp.get("/test/logged-error", async () => {
        throw new Error("Private diagnostic details");
      });

      const response = await loggingApp.inject({
        method: "GET",
        url: "/test/logged-error",
      });

      expect(response.statusCode).toBe(500);

      const events = logLines
        .join("")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));

      expect(events).toContainEqual(
        expect.objectContaining({
          level: 50,
          msg: "Unhandled server error",
          errorType: "Error",
          statusCode: 500,
        }),
      );

      expect(JSON.stringify(events)).not.toContain(
        "Private diagnostic details",
      );
    } finally {
      await loggingApp.close();
    }
  });

  // Проверка прикладных ошибок Lyrics.

  it("returns 404 for missing lyrics", async () => {
    app.get("/test/lyrics-not-found", async () => {
      throw new LyricsError(
        "Lyrics not found",
        "LYRICS_NOT_FOUND",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/lyrics-not-found",
    });

    expect(response.statusCode).toBe(404);

    expect(response.json()).toEqual({
      statusCode: 404,
      code: "LYRICS_NOT_FOUND",
      message: "Lyrics not found",
    });
  });

  it("returns 404 for instrumental tracks", async () => {
    app.get("/test/lyrics-instrumental", async () => {
      throw new LyricsError(
        "Track is instrumental",
        "LYRICS_INSTRUMENTAL",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/lyrics-instrumental",
    });

    expect(response.statusCode).toBe(404);

    expect(response.json()).toEqual({
      statusCode: 404,
      code: "LYRICS_INSTRUMENTAL",
      message: "Track is instrumental",
    });
  });

  // Проверка прикладных ошибок внешних интеграций.

  it("returns 504 for application upstream timeout", async () => {
    app.get("/test/application-upstream-timeout", async () => {
      throw new UpstreamError(
        "Upstream service timed out",
        "UPSTREAM_TIMEOUT",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/application-upstream-timeout",
    });

    expect(response.statusCode).toBe(504);

    expect(response.json()).toEqual({
      statusCode: 504,
      code: "UPSTREAM_TIMEOUT",
      message: "Upstream service timed out",
    });
  });

  it("returns 502 for application upstream error", async () => {
    app.get("/test/application-upstream-error", async () => {
      throw new UpstreamError(
        "Upstream service unavailable",
        "UPSTREAM_ERROR",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/application-upstream-error",
    });

    expect(response.statusCode).toBe(502);

    expect(response.json()).toEqual({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    });
  });

  // Проверка безопасной передачи Retry-After.

  it("returns 429 with valid Retry-After", async () => {
    app.get("/test/application-rate-limit", async () => {
      throw new UpstreamError(
        "Upstream rate limit exceeded",
        "RATE_LIMITED",
        "15",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/application-rate-limit",
    });

    expect(response.statusCode).toBe(429);

    expect(response.json()).toEqual({
      statusCode: 429,
      code: "RATE_LIMITED",
      message: "Upstream rate limit exceeded",
    });

    expect(response.headers["retry-after"]).toBe("15");
  });

  it.each([undefined, "invalid", "-10", "1.5", ""])(
    "omits invalid Retry-After: %s",
    async (retryAfter) => {
      app.get("/test/invalid-retry-after", async () => {
        throw new UpstreamError(
          "Upstream rate limit exceeded",
          "RATE_LIMITED",
          retryAfter,
        );
      });

      const response = await app.inject({
        method: "GET",
        url: "/test/invalid-retry-after",
      });

      expect(response.statusCode).toBe(429);
      expect(response.headers["retry-after"]).toBeUndefined();

      expect(response.json()).toEqual({
        statusCode: 429,
        code: "RATE_LIMITED",
        message: "Upstream rate limit exceeded",
      });
    },
  );
});
// Проверяет HTTP-ответы для ошибок записи событий воспроизведения.
describe("Playback event errors", () => {
  it.each([
    [new PlaybackTrackMismatchError(), 400, "PLAYBACK_TRACK_MISMATCH"],
    [new PlaybackEventConflictError(), 409, "PLAYBACK_EVENT_CONFLICT"],
    [new InvalidPlaybackEventError("Invalid completion rate"), 400, "INVALID_PLAYBACK_EVENT"],
    [new UpstreamError("Track not found in catalog", "TRACK_NOT_FOUND"), 404, "TRACK_NOT_FOUND"],
  ] as const)("maps %s to HTTP %i", async (error, statusCode, code) => {
    app.get("/test/playback-event-error", async () => {
      throw error;
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/playback-event-error",
    });

    expect(response.statusCode).toBe(statusCode);
    expect(response.json()).toEqual({
      statusCode,
      code,
      message: error.message,
    });
  });
});
