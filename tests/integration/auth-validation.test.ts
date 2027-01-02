import { Writable } from "node:stream";
import { asValue } from "awilix";
import type { AuthService } from "../../src/application/interfaces/services/auth-service.interface.js";


import { afterAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();
  return { env: { ...original.env, corsOrigins: ["http://localhost:5173"] } };
});

const app = buildApp();

afterAll(async () => {
  await app.close();
});

describe("POST /auth/login validation", () => {
  it("rejects invalid email", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "invalid-email",
        password: "TestPassword123!",
      },
    });

    expect(response.statusCode).toBe(400);
  });

  it("rejects missing password", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      headers: { origin: "http://localhost:5173" },
      payload: {
        email: "user@example.com",
      },
    });

    expect(response.statusCode).toBe(400);
  });
});


describe("Login log safety", () => {
  it("does not expose passwords or tokens in successful login logs", async () => {
    const password = "PrivateLoginPassword123!";
    const accessToken = "private-login-access-token";
    const refreshToken = "private-login-refresh-token";

    const logLines: string[] = [];

    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });

    const login = vi.fn<AuthService["login"]>().mockResolvedValue({
      userId: "test-user",
      accessToken,
      accessTokenExpiresAt: "2030-01-01T00:00:00.000Z",
      refreshToken,
      refreshTokenExpiresAt: new Date("2030-01-08T00:00:00.000Z"),
    });

    const loggingApp = buildApp({
      logger: {
        level: "info",
        stream,
      },
    });

    try {
      await loggingApp.ready();

      loggingApp.diContainer.register({
        authService: asValue({ login }),
      });

      const response = await loggingApp.inject({
        method: "POST",
        url: "/auth/login",
        headers: {
          origin: "http://localhost:5173",
        },
        payload: {
          email: "test@example.com",
          password,
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.json().accessToken).toBe(accessToken);
      expect(response.headers["cache-control"]).toBe("no-store");

      const cookie = String(response.headers["set-cookie"]);

      expect(cookie).toContain(`refreshToken=${refreshToken}`);
      expect(cookie).toMatch(/HttpOnly/i);

      expect(response.body).not.toContain(password);
      expect(response.body).not.toContain(refreshToken);

      const logs = logLines.join("");

      expect(logs).toContain("request completed");
      expect(logs).not.toContain(password);
      expect(logs).not.toContain(accessToken);
      expect(logs).not.toContain(refreshToken);
    } finally {
      await loggingApp.close();
    }
  });
});
