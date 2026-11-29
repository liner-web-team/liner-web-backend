
/**
 * Интеграционные тесты защищённого поиска LINER Catalog.
 * Проверяют авторизацию, валидацию и передачу userId.
 * Внешний Catalog API заменяется тестовым Axios-клиентом.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";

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
});
