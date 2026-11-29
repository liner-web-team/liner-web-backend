
/**
 * Интеграционные тесты защищённого маршрута GET /auth/me.
 * Проверяют отсутствие токена, неправильный формат,
 * недействительную подпись, истечение JWT и успешный доступ.
 * Не требуют реального подключения к Neon PostgreSQL.
 */

import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/config/env.js")>();

  return {
    env: {
      ...original.env,
      jwtSecret: "liner-web-integration-test-secret-32-bytes",
    },
  };
});

import { buildApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";

// Для проверки JWT реальные запросы к БД не требуются.
const app = buildApp(
  {},
  { database: {} as FastifyInstance["db"] },
);

afterAll(async () => {
  await app.close();
});

// Создаёт JWT с указанным сроком действия и ключом подписи.
async function createTestToken(
  userId: string,
  expiresInSeconds: number,
  secret = env.jwtSecret,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt(now - 120)
    .setExpirationTime(now + expiresInSeconds)
    .sign(new TextEncoder().encode(secret));
}

describe("GET /auth/me", () => {
  it("returns 401 when access token is missing", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 401 for invalid Authorization header", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: "Basic invalid-token",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 401 for malformed JWT", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: "Bearer invalid-jwt-token",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 401 for expired JWT", async () => {
    const token = await createTestToken("test-user-123", -60);

    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 401 for JWT with invalid signature", async () => {
    const token = await createTestToken(
      "test-user-123",
      300,
      "different-signing-key-for-negative-jwt-test",
    );

    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("returns 200 and userId for valid JWT", async () => {
    const userId = "test-user-123";
    const token = await createTestToken(userId, 300);

    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      user: {
        id: userId,
      },
    });
  });
});
