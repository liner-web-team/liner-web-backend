// Интеграционные проверки HTTP-маршрута обновления сессии.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../../src/app.js";
import type { SessionRecord, SessionRepository } from "../../src/application/interfaces/repositories/session-repository.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();
  return { env: { ...original.env, jwtSecret: "liner-web-integration-test-secret-32-bytes" } };
});

describe("POST /auth/refresh", () => {
  let app: FastifyInstance;
  let session: SessionRecord;
  const findByTokenHash = vi.fn<SessionRepository["findByTokenHash"]>();
  const rotateSession = vi.fn<SessionRepository["rotateSession"]>();
  const createSession = vi.fn<SessionRepository["createSession"]>();

  beforeEach(async () => {
    session = { id: "session-a", userId: "user-a", tokenHash: "hash:old", createdAt: new Date(), expiresAt: new Date(Date.now() + 600000), revokedAt: null, replacedById: null, userAgent: null, signedInAt: null };
    findByTokenHash.mockReset().mockResolvedValue(session);
    rotateSession.mockReset().mockResolvedValue("session-b");
    createSession.mockReset();
    app = buildApp({}, { database: {} as FastifyInstance["db"] });
    await app.ready();
    app.diContainer.register({
      sessionRepository: asValue({ findByTokenHash, rotateSession, createSession }),
      refreshTokenService: asValue({ generate: () => "new-token", hash: (token: string) => `hash:${token}` }),
      secureRefreshCookie: asValue(true),
    });
  });
  afterEach(async () => { await app.close(); });

  // Отправляет запрос с cookie либо без неё.
  function send(cookie?: string) {
    return app.inject({ method: "POST", url: "/auth/refresh", headers: cookie === undefined ? {} : { cookie } });
  }

  it("returns new access token and authenticated user without bearer token", async () => {
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ user: { id: "user-a" }, accessToken: expect.any(String), accessTokenExpiresAt: expect.any(String) });
    expect(findByTokenHash).toHaveBeenCalledWith("hash:old");
    expect(rotateSession).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ sessionId: "session-a", tokenHash: "hash:new-token" }));
    expect(createSession).not.toHaveBeenCalled();
  });

  it("sets protected refresh cookie and prevents caching", async () => {
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(200);
    const cookie = String(response.headers["set-cookie"]);
    expect(cookie).toContain("refreshToken=new-token");
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*Path=\/auth(?:;|$)/i);
    expect(cookie).toMatch(/;\s*Expires=/i);
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("issues a JWT accepted by GET /auth/me", async () => {
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(200);
    const me = await app.inject({ method: "GET", url: "/auth/me", headers: { authorization: `Bearer ${response.json().accessToken}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({ user: { id: "user-a" } });
  });

  it.each([undefined, "refreshToken=", "other=old"])("rejects missing refresh cookie %s", async (cookie) => {
    const response = await send(cookie);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(findByTokenHash).not.toHaveBeenCalled();
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it.each(["unknown", "expired", "revoked", "replaced"])("rejects %s session", async (state) => {
    if (state === "unknown") findByTokenHash.mockResolvedValue(null);
    if (state === "expired") session.expiresAt = new Date(Date.now() - 1000);
    if (state === "revoked") session.revokedAt = new Date();
    if (state === "replaced") session.replacedById = "session-b";
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(rotateSession).not.toHaveBeenCalled();
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("does not clear cookie when rotation race is lost", async () => {
    rotateSession.mockResolvedValue(null);
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("returns 500 without issuing cookies when rotation fails", async () => {
    rotateSession.mockRejectedValue(new Error("Database failure"));
    const response = await send("refreshToken=old");
    expect(response.statusCode).toBe(500);
    expect(response.headers["set-cookie"]).toBeUndefined();
  });
});
