// Интеграционные тесты политики CORS.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv(
    "CORS_ORIGIN",
    "http://localhost:5173, https://web.notliner.lol",
  );
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("CORS", () => {
  it.each([
    "http://localhost:5173",
    "https://web.notliner.lol",
  ])("allows configured origin: %s", async (origin) => {
    const { buildApp } = await import("../../src/app.js");
    const app = buildApp();

    try {
      const response = await app.inject({
        method: "GET",
        url: "/health",
        headers: { origin },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers["access-control-allow-credentials"]).toBe("true");
    } finally {
      await app.close();
    }
  });

  it("does not allow another browser origin", async () => {
    const { buildApp } = await import("../../src/app.js");
    const app = buildApp();

    try {
      const response = await app.inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:9999",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("supports a single configured origin", async () => {
    vi.stubEnv("CORS_ORIGIN", "http://localhost:5173");

    const { buildApp } = await import("../../src/app.js");
    const app = buildApp();

    try {
      const response = await app.inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:5173",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBe(
        "http://localhost:5173",
      );
    } finally {
      await app.close();
    }
  });

  it("does not enable CORS when origins are empty", async () => {
    vi.stubEnv("CORS_ORIGIN", " , ");

    const { buildApp } = await import("../../src/app.js");
    const app = buildApp();

    try {
      const response = await app.inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:5173",
        },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it.each([
    "http://localhost:5173",
    "https://web.notliner.lol",
  ])("allows authenticated preflight from: %s", async (origin) => {
    const { buildApp } = await import("../../src/app.js");
    const app = buildApp();

    try {
      const response = await app.inject({
        method: "OPTIONS",
        url: "/auth/me",
        headers: {
          origin,
          "access-control-request-method": "GET",
          "access-control-request-headers": "authorization",
        },
      });

      expect(response.statusCode).toBe(204);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers["access-control-allow-credentials"]).toBe("true");
      expect(response.headers["access-control-allow-headers"]).toContain(
        "authorization",
      );
    } finally {
      await app.close();
    }
  });
});