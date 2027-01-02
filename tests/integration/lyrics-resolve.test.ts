
/**
 * Интеграционные тесты защищённого маршрута Lyrics API.
 * Проверяют JWT, валидацию ID и метаданных,
 * передачу userId и взаимодействие с LyricsService.
 * Реальные HTTP-запросы к микросервису не выполняются.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { AxiosError } from "axios";

import { buildApp } from "../../src/app.js";

describe("GET /lyrics/tracks/:id/resolve", () => {
    let app: FastifyInstance;

    const lyricsGet = vi.fn();

    const verifyAccessToken = vi.fn(async (token: string) => ({
        userId: token === "token-a" ? "user-a" : "user-b",
    }));

    beforeEach(async () => {
        vi.clearAllMocks();

        lyricsGet.mockResolvedValue({
            data: {
                trackId: "XkIztstvRKc",
                cached: false,
                lyrics: {
                    syncLevel: "word_level",
                    contentKind: "word_synced",
                },
            },
        });

        app = buildApp({}, {
            database: {} as FastifyInstance["db"],
        });

        await app.ready();

        // Подменяем внешние зависимости тестовыми реализациями.
        app.diContainer.register({
            authService: asValue({ verifyAccessToken }),
            lyricsClient: asValue({ get: lyricsGet }),
        });
    });

    afterEach(async () => {
        await app.close();
    });

    it("returns 401 without access token", async () => {
        const response = await app.inject({
            method: "GET",
            url: "/lyrics/tracks/XkIztstvRKc/resolve",
        });

        expect(response.statusCode).toBe(401);
        expect(lyricsGet).not.toHaveBeenCalled();
    });

    it("passes track metadata and authenticated user ID", async () => {
        const response = await app.inject({
            method: "GET",
            url:
                "/lyrics/tracks/XkIztstvRKc/resolve" +
                "?title=Whiskey%20in%20the%20Jar" +
                "&artist=Metallica" +
                "&durationMs=400000",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(200);

        expect(verifyAccessToken).toHaveBeenCalledWith("token-a");

        expect(lyricsGet).toHaveBeenCalledWith(
            "/v1/tracks/XkIztstvRKc/lyrics/resolve",
            expect.objectContaining({
                headers: {
                    "x-liner-user-id": "user-a",
                },
                params: {
                    title: "Whiskey in the Jar",
                    artist: "Metallica",
                    durationMs: 400000,
                },
            }),
        );

        expect(response.json().lyrics).toMatchObject({
            syncLevel: "word_level",
            contentKind: "word_synced",
        });
    });

    it("supports SoundCloud track identifiers", async () => {
        const response = await app.inject({
            method: "GET",
            url: "/lyrics/tracks/sc:258323414/resolve",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(200);

        expect(lyricsGet).toHaveBeenCalledWith(
            "/v1/tracks/sc%3A258323414/lyrics/resolve",
            expect.objectContaining({
                headers: {
                    "x-liner-user-id": "user-a",
                },
            }),
        );
    });

    it("rejects invalid track identifiers", async () => {
        const response = await app.inject({
            method: "GET",
            url: "/lyrics/tracks/invalid/resolve",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(400);
        expect(lyricsGet).not.toHaveBeenCalled();
    });

    it("rejects invalid durationMs", async () => {
        const response = await app.inject({
            method: "GET",
            url:
                "/lyrics/tracks/XkIztstvRKc/resolve" +
                "?durationMs=0",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(400);
        expect(lyricsGet).not.toHaveBeenCalled();
    });


    it("returns 404 when Lyrics API cannot find lyrics", async () => {
        const error = Object.assign(
            new AxiosError("Not Found"),
            {
                response: {
                    status: 404,
                    data: {
                        code: "LYRICS_NOT_FOUND",
                    },
                },
            },
        );

        lyricsGet.mockRejectedValueOnce(error);

        const response = await app.inject({
            method: "GET",
            url: "/lyrics/tracks/XkIztstvRKc/resolve",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(404);
        expect(response.json()).toMatchObject({
            statusCode: 404,
            code: "LYRICS_NOT_FOUND",
            message: "Lyrics not found",
        });
    });


    it("returns safe 500 when Lyrics API fails unexpectedly", async () => {
        const error = new Error("Sensitive upstream error details");

        lyricsGet.mockRejectedValueOnce(error);

        const response = await app.inject({
            method: "GET",
            url: "/lyrics/tracks/XkIztstvRKc/resolve",
            headers: {
                authorization: "Bearer token-a",
            },
        });

        expect(response.statusCode).toBe(500);

        expect(response.json()).toMatchObject({
            statusCode: 500,
            code: "INTERNAL_SERVER_ERROR",
        });

        expect(response.body).not.toContain(
            "Sensitive upstream error details",
        );
    });

  it("returns 429 with safe Retry-After", async () => {
    lyricsGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Sensitive upstream details", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 429,
            data: { code: "RATE_LIMITED" },
            headers: { "retry-after": "15" },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("15");
    expect(response.json().code).toBe("RATE_LIMITED");
    expect(response.body).not.toContain("Sensitive upstream details");
  });

  it("rejects unsafe Retry-After headers", async () => {
    lyricsGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Rate limited", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 429,
            data: { code: "RATE_LIMITED" },
            headers: {
              "retry-after": "15\r\nX-Injected: true",
            },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBeUndefined();
    expect(response.headers["x-injected"]).toBeUndefined();
  });

  it("returns safe 502 for upstream 503", async () => {
    lyricsGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Sensitive server error", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 503,
            data: { code: "INTERNAL_ERROR" },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(502);
    expect(response.json().code).toBe("UPSTREAM_ERROR");
    expect(response.body).not.toContain("Sensitive server error");
  });

  it("returns safe 504 for upstream timeout", async () => {
    lyricsGet.mockRejectedValueOnce(
      new AxiosError("Sensitive timeout", "ECONNABORTED"),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(504);
    expect(response.json().code).toBe("UPSTREAM_TIMEOUT");
    expect(response.body).not.toContain("Sensitive timeout");
  });

  it("returns safe 502 for DNS failure", async () => {
    lyricsGet.mockRejectedValueOnce(
      new AxiosError("Sensitive DNS details", "ENOTFOUND"),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(502);
    expect(response.json().code).toBe("UPSTREAM_ERROR");
    expect(response.body).not.toContain("Sensitive DNS details");
  });

  it("returns 404 when track is instrumental", async () => {
    lyricsGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Instrumental track", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 404,
            data: { code: "LYRICS_INSTRUMENTAL" },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/lyrics/tracks/XkIztstvRKc/resolve",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().code).toBe("LYRICS_INSTRUMENTAL");
  });


});
