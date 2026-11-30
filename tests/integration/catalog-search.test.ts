
//Интеграционные тесты защищённого поиска LINER Catalog.Проверяют авторизацию, валидацию и передачу userId.
// Внешний Catalog API заменяется тестовым Axios-клиентом.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { AxiosError } from "axios";

import { buildApp } from "../../src/app.js";

describe("GET /catalog/search", () => {
  let app: FastifyInstance;

  const catalogGet = vi.fn();

  const verifyAccessToken = vi.fn(async (token: string) => {
    return {
      userId: token === "token-a" ? "user-a" : "user-b",
    };
  });

  beforeEach(async () => {
    vi.clearAllMocks();

    catalogGet.mockResolvedValue({
      data: { items: [] },
    });

    app = buildApp({}, {
      database: {} as FastifyInstance["db"],
    });

    await app.ready();

    // Подменяем внешние зависимости без реальных HTTP-запросов.
    app.diContainer.register({
      authService: asValue({ verifyAccessToken }),
      catalogClient: asValue({ get: catalogGet }),
    });
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns 401 without access token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica&type=track",
    });

    expect(response.statusCode).toBe(401);
    expect(catalogGet).not.toHaveBeenCalled();
  });

  it("passes the authenticated user ID to Catalog", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica&type=track",
      headers: {
        authorization: "Bearer token-a",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [] });

    expect(verifyAccessToken).toHaveBeenCalledWith("token-a");

    expect(catalogGet).toHaveBeenCalledWith(
      "/v1/catalog/search",
      expect.objectContaining({
        headers: {
          "x-liner-user-id": "user-a",
        },
        params: {
          q: "Metallica",
          type: "track",
        },
      }),
    );
  });

  it("keeps user IDs separate between requests", async () => {
    for (const token of ["token-a", "token-b"]) {
      const response = await app.inject({
        method: "GET",
        url: "/catalog/search?q=Metallica",
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(response.statusCode).toBe(200);
    }

    expect(catalogGet).toHaveBeenCalledTimes(2);

    expect(catalogGet.mock.calls[0]?.[1]?.headers).toEqual({
      "x-liner-user-id": "user-a",
    });

    expect(catalogGet.mock.calls[1]?.[1]?.headers).toEqual({
      "x-liner-user-id": "user-b",
    });
  });

  it("rejects requests without search query", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/catalog/search",
      headers: {
        authorization: "Bearer token-a",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(catalogGet).not.toHaveBeenCalled();
  });

  it("rejects unsupported search types", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica&type=unknown",
      headers: {
        authorization: "Bearer token-a",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(catalogGet).not.toHaveBeenCalled();
  });


  it("returns 429 and safe Retry-After from Catalog API", async () => {
    catalogGet.mockRejectedValueOnce(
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
      url: "/catalog/search?q=Metallica",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBe("15");
    expect(response.json()).toEqual({
      statusCode: 429,
      code: "RATE_LIMITED",
      message: "Upstream rate limit exceeded",
    });
    expect(response.body).not.toContain("Sensitive upstream details");
  });

  it("rejects unsafe Retry-After headers", async () => {
    catalogGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Rate limit", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 429,
            data: { code: "RATE_LIMITED" },
            headers: { "retry-after": "15\r\nX-Injected: true" },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(429);
    expect(response.headers["retry-after"]).toBeUndefined();
    expect(response.headers["x-injected"]).toBeUndefined();
  });

  it("returns safe 502 when Catalog API returns 503", async () => {
    catalogGet.mockRejectedValueOnce(
      Object.assign(
        new AxiosError("Sensitive internal details", "ERR_BAD_RESPONSE"),
        {
          response: {
            status: 503,
            data: { code: "CATALOG_UNAVAILABLE" },
          },
        },
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    });
    expect(response.body).not.toContain("Sensitive internal details");
  });

  it("returns safe 504 when Catalog API times out", async () => {
    catalogGet.mockRejectedValueOnce(
      new AxiosError(
        "Sensitive timeout details",
        "ECONNABORTED",
      ),
    );

    const response = await app.inject({
      method: "GET",
      url: "/catalog/search?q=Metallica",
      headers: { authorization: "Bearer token-a" },
    });

    expect(response.statusCode).toBe(504);
    expect(response.json()).toEqual({
      statusCode: 504,
      code: "UPSTREAM_TIMEOUT",
      message: "Upstream service timed out",
    });
    expect(response.body).not.toContain("Sensitive timeout details");
  });

});
