
/**
 * Интеграционные тесты защищённого маршрута GET /auth/me.
 * Проверяют отсутствие токена, неправильный формат,
 * недействительную подпись, истечение JWT и успешный доступ.
 * Не требуют реального подключения к Neon PostgreSQL.
 */

import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";
import { asValue } from "awilix";
import type { SessionRepository } from "../../src/application/interfaces/repositories/session-repository.interface.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";
const isActiveSession = vi.fn<SessionRepository["isActiveSession"]>();

//Использует реальный JWT и изолирует обращение к БД.
const app = buildApp(
  {},
  { database: {} as FastifyInstance["db"] },
);

beforeAll(async () => {
  await app.ready();
  app.diContainer.register({ sessionRepository: asValue({ isActiveSession }) });
});

beforeEach(() => {
  isActiveSession.mockReset().mockResolvedValue(true);
});

afterAll(async () => {
  await app.close();
});

// Создаёт JWT с указанным сроком действия и ключом подписи.
async function createTestToken(
  userId: string,
  expiresInSeconds: number,
  secret = env.jwtSecret,
  sid: string | null = sessionId,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT(sid === null ? {} : { sid })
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
    const token = await createTestToken(userId, -60);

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
      userId,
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
    const token = await createTestToken(userId, 300);

    const response = await app.inject({
      method: "GET",
      url: "/auth/me",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ user: { id: userId } });
    expect(isActiveSession).toHaveBeenCalledWith({
      sessionId, userId, now: expect.any(Date),
    });
  });

  it("rejects an old JWT without sid before querying the database", async () => {
    const token = await createTestToken(userId, 300, env.jwtSecret, null);
    const response = await app.inject({
      method: "GET", url: "/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(401);
    expect(isActiveSession).not.toHaveBeenCalled();
  });

  it("rejects a JWT when the session is not active", async () => {
    isActiveSession.mockResolvedValue(false);
    const token = await createTestToken(userId, 300);
    const response = await app.inject({
      method: "GET", url: "/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("does not allow protected access when session lookup fails", async () => {
    isActiveSession.mockRejectedValue(new Error("Sensitive database details"));
    const token = await createTestToken(userId, 300);
    const response = await app.inject({
      method: "GET", url: "/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("Sensitive database details");
  });
});
