//Проверяет защиту POST-маршрутов авторизации от CSRF.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../../src/app.js";
import type { AuthService } from "../../src/application/interfaces/services/auth-service.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();

  return {
    env: {
      ...original.env,
      signupNetworkSecret: "1a".repeat(32),
      corsOrigins: ["http://localhost:5173", "https://web.notliner.lol"],
    },
  };
});

const loginPayload = {
  email: "user@example.com",
  password: "TestPassword123!",
};

const session = {
  userId: "test-user",
  accessToken: "test-access-token",
  accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
  refreshToken: "test-refresh-token",
  refreshTokenExpiresAt: new Date("2030-01-08T00:00:00.000Z"),
};

const routes = [
  { path: "login", payload: loginPayload, status: 200 },
  {
    path: "register",
    payload: { ...loginPayload, username: "test-user", displayName: "Test User" },
    status: 201,
  },
  { path: "refresh", payload: {}, status: 200 },
  { path: "logout", payload: {}, status: 204 },
] as const;

describe("Auth origin protection", () => {
  let app: FastifyInstance;

  const authService = {
    login: vi.fn<AuthService["login"]>(),
    refresh: vi.fn<AuthService["refresh"]>(),
    register: vi.fn<AuthService["register"]>(),
    logout: vi.fn<AuthService["logout"]>(),
  };

  beforeEach(async () => {
    authService.login.mockReset().mockResolvedValue(session);
    authService.refresh.mockReset().mockResolvedValue(session);
    authService.register.mockReset().mockResolvedValue({ userId: session.userId });
    authService.logout.mockReset().mockResolvedValue(undefined);

    app = buildApp();
    await app.ready();

    app.diContainer.register({ authService: asValue(authService) });
  });

  afterEach(async () => {
    await app.close();
  });

  //Каждый маршрут должен отклонять запрос до вызова сервиса.
  describe.each(routes)("POST /auth/$path", ({ path, payload, status }) => {
    it.each([
      undefined,
      "null",
      "https://evil.example",
      "https://other.notliner.lol",
      "https://web.notliner.lol.evil.example",
      "http://localhost:9999",
      "http://localhost:5173 https://evil.example",
    ])("rejects untrusted origin: %s", async (origin) => {
      const response = await app.inject({
        method: "POST",
        url: `/auth/${path}`,
        headers: {
          cookie: "refreshToken=existing",
          ...(origin === undefined ? {} : { origin }),
        },
        payload,
      });

      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        statusCode: 403,
        code: "CSRF_ORIGIN_FORBIDDEN",
      });
      expect(authService[path]).not.toHaveBeenCalled();
      expect(response.headers["set-cookie"]).toBeUndefined();
    });

    it.each(["http://localhost:5173", "https://web.notliner.lol"])(
      "accepts trusted origin: %s",
      async (origin) => {
        const response = await app.inject({
          method: "POST",
          url: `/auth/${path}`,
          headers: { origin, cookie: "refreshToken=existing" },
          payload,
        });

        expect(response.statusCode).toBe(status);
        expect(authService[path]).toHaveBeenCalledTimes(1);
        expect(response.headers["access-control-allow-origin"]).toBe(origin);
      },
    );
  });

  it("rejects a foreign HTML form before parsing the body", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/logout",
      headers: {
        origin: "https://evil.example",
        cookie: "refreshToken=existing",
        "content-type": "application/x-www-form-urlencoded",
      },
      payload: "logout=true",
    });

    expect(response.statusCode).toBe(403);
    expect(authService.logout).not.toHaveBeenCalled();
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("allows CORS preflight for trusted auth POST requests", async () => {
    const response = await app.inject({
      method: "OPTIONS",
      url: "/auth/refresh",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(authService.refresh).not.toHaveBeenCalled();
  });

  it("does not apply the origin requirement to GET /auth/me", async () => {
    const response = await app.inject({ method: "GET", url: "/auth/me" });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ code: "UNAUTHORIZED" });
  });
});
