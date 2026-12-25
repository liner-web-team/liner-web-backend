//Проверяет ограничения количества попыток входа.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../../src/app.js";
import { AuthError } from "../../src/application/errors/auth.error.js";
import type { AuthService } from "../../src/application/interfaces/services/auth-service.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<
    typeof import("../../src/config/env.js")
  >();

  return {
    env: {
      ...original.env,
      corsOrigins: ["http://localhost:5173"],
      authRateLimitStore: "memory",
    },
  };
});

describe("POST /auth/login rate limiting", () => {
  let app: FastifyInstance;

  const login = vi.fn<AuthService["login"]>();

  beforeEach(async () => {
    login.mockReset().mockRejectedValue(
      new AuthError(
        "Invalid email or password",
        "INVALID_CREDENTIALS",
      ),
    );

    app = buildApp({
      trustProxy: ["192.0.2.254"],
    });

    await app.ready();

    app.diContainer.register({
      authService: asValue({ login }),
    });
  });

  afterEach(async () => {
    await app.close();
  });

  function attemptLogin(
    email: string,
    remoteAddress: string,
    forwardedFor?: string,
  ) {
    return app.inject({
      method: "POST",
      url: "/auth/login",
      remoteAddress,
      headers: {
        origin: "http://localhost:5173",
        ...(forwardedFor
          ? { "x-forwarded-for": forwardedFor }
          : {}),
      },
      payload: {
        email,
        password: "TestPassword123!",
      },
    });
  }

  //Проверяет ограничение по IP независимо от email.
  it("limits login attempts from the same IP", async () => {
    for (let i = 0; i < 20; i++) {
      const response = await attemptLogin(
        `user${i}@example.com`,
        "192.0.2.1",
      );

      expect(response.statusCode).toBe(401);
    }

    const response = await attemptLogin(
      "another@example.com",
      "192.0.2.1",
    );

    expect(response.statusCode).toBe(429);

    expect(response.json()).toMatchObject({
      statusCode: 429,
      code: "RATE_LIMITED",
    });

    expect(Number(response.headers["retry-after"]))
      .toBeGreaterThan(0);

    expect(login).toHaveBeenCalledTimes(20);

    const otherIp = await attemptLogin(
      "another@example.com",
      "192.0.2.2",
    );

    expect(otherIp.statusCode).toBe(401);
  });

  //Проверяет ограничение по email при смене IP и регистра символов.
  it("limits attempts for the same normalized email", async () => {
    for (let i = 0; i < 10; i++) {
      const response = await attemptLogin(
        "user@example.com",
        `192.0.2.${i + 1}`,
      );

      expect(response.statusCode).toBe(401);
    }

    const response = await attemptLogin(
      "USER@EXAMPLE.COM",
      "192.0.2.100",
    );

    expect(response.statusCode).toBe(429);

    expect(response.json()).toMatchObject({
      statusCode: 429,
      code: "RATE_LIMITED",
    });

    expect(Number(response.headers["retry-after"]))
      .toBeGreaterThan(0);

    expect(login).toHaveBeenCalledTimes(10);

    const otherAccount = await attemptLogin(
      "another@example.com",
      "192.0.2.100",
    );

    expect(otherAccount.statusCode).toBe(401);
  });

  it("ignores spoofed IP headers from untrusted clients", async () => {
    for (let i = 0; i < 20; i++) {
      const response = await attemptLogin(
        `user${i}@example.com`,
        "192.0.2.1",
        `198.51.100.${i + 1}`,
      );

      expect(response.statusCode).toBe(401);
    }

    const response = await attemptLogin(
      "another@example.com",
      "192.0.2.1",
      "198.51.100.100",
    );

    expect(response.statusCode).toBe(429);
    expect(login).toHaveBeenCalledTimes(20);
  });

  it("uses the client IP behind a trusted proxy", async () => {
    for (let i = 0; i < 20; i++) {
      const response = await attemptLogin(
        `user${i}@example.com`,
        "192.0.2.254",
        `198.51.100.${i + 1}, 203.0.113.10`,
      );

      expect(response.statusCode).toBe(401);
    }

    const response = await attemptLogin(
      "another@example.com",
      "192.0.2.254",
      "198.51.100.100, 203.0.113.10",
    );

    expect(response.statusCode).toBe(429);
    expect(login).toHaveBeenCalledTimes(20);

    const otherClient = await attemptLogin(
      "another@example.com",
      "192.0.2.254",
      "203.0.113.11",
    );

    expect(otherClient.statusCode).toBe(401);
  });
});