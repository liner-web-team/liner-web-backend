//Интеграционные проверки Logout с реальной проверкой JWT.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";

import { buildApp } from "../../src/app.js";
import type {
  SessionRecord,
  SessionRepository,
} from "../../src/application/interfaces/repositories/session-repository.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();
  return {
    env: {
      ...original.env,
      corsOrigins: ["http://localhost:5173"],
      jwtSecret: "liner-web-integration-test-secret-32-bytes",
    },
  };
});

const secret = "liner-web-integration-test-secret-32-bytes";
const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";
const otherSessionId = "b0000000-0000-4000-8000-000000000002";

function createSessionRecord(id: string, tokenHash: string): SessionRecord {
  return {
    id,
    userId,
    tokenHash,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 600_000),
    revokedAt: null,
    replacedById: null,
    userAgent: null,
    signedInAt: null,
  };
}

//Формирует JWT для заданной пользовательской сессии.
async function token(sid = sessionId, ttl = 300): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ sid })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt(now - 60)
    .setExpirationTime(now + ttl)
    .sign(new TextEncoder().encode(secret));
}

describe("POST /auth/logout", () => {
  let app: FastifyInstance;
  let current: SessionRecord;
  let other: SessionRecord;
  const revokeSessionByTokenHash =
    vi.fn<SessionRepository["revokeSessionByTokenHash"]>();
  const isActiveSession = vi.fn<SessionRepository["isActiveSession"]>();
  const findByTokenHash = vi.fn<SessionRepository["findByTokenHash"]>();
  const rotateSession = vi.fn<SessionRepository["rotateSession"]>();
  const createSession = vi.fn<SessionRepository["createSession"]>();

  beforeEach(async () => {
    current = createSessionRecord(sessionId, "hash:current");
    other = createSessionRecord(otherSessionId, "hash:other");

    revokeSessionByTokenHash.mockReset().mockImplementation(
      async (hash, now) => {
        const session = [current, other].find((item) => item.tokenHash === hash);

        if (session && !session.revokedAt && session.expiresAt > now) {
          session.revokedAt = now;
        }
      },
    );

    isActiveSession.mockReset().mockImplementation(async (input) =>
      [current, other].some((session) =>
        session.id === input.sessionId &&
        session.userId === input.userId &&
        session.revokedAt === null &&
        session.replacedById === null &&
        session.expiresAt > input.now,
      ),
    );

    findByTokenHash.mockReset().mockImplementation(async (hash) =>
      [current, other].find((session) => session.tokenHash === hash) ?? null,
    );
    rotateSession.mockReset();
    createSession.mockReset();

    app = buildApp({}, { database: {} as FastifyInstance["db"] });
    await app.ready();

    app.diContainer.register({
      sessionRepository: asValue({
        createSession,
        findByTokenHash,
        rotateSession,
        isActiveSession,
        revokeSessionByTokenHash,
      }),
      refreshTokenService: asValue({
        generate: () => "new-token",
        hash: (refreshToken: string) => `hash:${refreshToken}`,
      }),
      secureRefreshCookie: asValue(true),
    });
  });

  afterEach(async () => {
    await app.close();
  });

  //Отправляет запрос Logout без обязательного Access Token.
  function logout(cookie?: string, accessToken?: string) {
    return app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: {
        origin: "http://localhost:5173",
        ...(cookie === undefined ? {} : { cookie }),
        ...(accessToken === undefined
          ? {}
          : { authorization: `Bearer ${accessToken}` }),
      },
    });
  }

  function me(accessToken: string) {
    return app.inject({
      method: "GET",
      url: "/auth/me",
      headers: { authorization: `Bearer ${accessToken}` },
    });
  }

  it("revokes the current session without an Authorization header", async () => {
    const response = await logout("refreshToken=current");

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(revokeSessionByTokenHash).toHaveBeenCalledExactlyOnceWith(
      "hash:current", expect.any(Date),
    );
    expect(current.revokedAt).toBeInstanceOf(Date);
    expect(other.revokedAt).toBeNull();
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("clears the refresh cookie with matching security attributes", async () => {
    const response = await logout("refreshToken=current");

    expect(response.statusCode).toBe(204);
    const cookie = String(response.headers["set-cookie"]);
    expect(cookie).toMatch(/^refreshToken=;/);
    expect(cookie).toMatch(/;\s*Path=\/auth(?:;|$)/i);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
    expect(cookie).toMatch(/;\s*(?:Max-Age=0|Expires=Thu, 01 Jan 1970)/i);
  });

  it("allows logout with an expired access token", async () => {
    const expired = await token(sessionId, -10);
    const response = await logout("refreshToken=current", expired);

    expect(response.statusCode).toBe(204);
    expect(current.revokedAt).toBeInstanceOf(Date);
  });

  it.each([undefined, "refreshToken=", "other=ignored"])(
    "returns 204 for a missing refresh token: %j",
    async (cookie) => {
      const response = await logout(cookie);

      expect(response.statusCode).toBe(204);
      expect(response.headers["set-cookie"]).toBeDefined();
      expect(revokeSessionByTokenHash).not.toHaveBeenCalled();
    },
  );

  it("returns 204 for an unknown refresh token without revoking other sessions", async () => {
    const response = await logout("refreshToken=unknown");

    expect(response.statusCode).toBe(204);
    expect(current.revokedAt).toBeNull();
    expect(other.revokedAt).toBeNull();
  });

  it("allows repeated logout without changing the original revocation time", async () => {
    expect((await logout("refreshToken=current")).statusCode).toBe(204);
    const revokedAt = current.revokedAt;
    expect((await logout("refreshToken=current")).statusCode).toBe(204);
    expect(current.revokedAt).toBe(revokedAt);
  });

  it("rejects subsequent requests with the previously valid access token", async () => {
    const accessToken = await token();

    expect((await me(accessToken)).statusCode).toBe(200);
    expect((await logout("refreshToken=current")).statusCode).toBe(204);

    const response = await me(accessToken);
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("preserves access on another device belonging to the same user", async () => {
    const otherAccessToken = await token(otherSessionId);

    expect((await logout("refreshToken=current")).statusCode).toBe(204);
    expect((await me(otherAccessToken)).statusCode).toBe(200);
    expect(other.revokedAt).toBeNull();
  });

  it("rejects refresh after logout", async () => {
    expect((await logout("refreshToken=current")).statusCode).toBe(204);

    const response = await app.inject({
      method: "POST",
      url: "/auth/refresh",
      headers: { origin: "http://localhost:5173", cookie: "refreshToken=current" },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(rotateSession).not.toHaveBeenCalled();
  });

  it("does not report success or clear the cookie when revocation fails", async () => {
    revokeSessionByTokenHash.mockRejectedValue(new Error("Sensitive database details"));

    const response = await logout("refreshToken=current");

    expect(response.statusCode).toBe(500);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.body).not.toContain("Sensitive database details");
  });
});
