//Интеграционные тесты политики CORS.

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  vi,
} from "vitest";

import type { FastifyInstance } from "fastify";

//Создаёт приложение для группы тестов с общей конфигурацией CORS.
function setupCorsApp(
  corsOrigin: string,
): () => FastifyInstance {
  let app: FastifyInstance | undefined;

  beforeAll(async () => {
    vi.stubEnv("CORS_ORIGIN", corsOrigin);

    vi.resetModules();

    const { buildApp } = await import("../../src/app.js");

    app = buildApp();

    await app.ready();
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  return () => {
    if (!app) {
      throw new Error("CORS test application is not initialized");
    }

    return app;
  };
}

describe("CORS", () => {
  describe("Multiple configured origins", () => {
    const getApp = setupCorsApp(
      "http://localhost:5173, https://web.notliner.lol",
    );

    it.each([
      "http://localhost:5173",
      "https://web.notliner.lol",
    ])("allows configured origin: %s", async (origin) => {
      const response = await getApp().inject({
        method: "GET",
        url: "/health",
        headers: { origin },
      });

      expect(response.statusCode).toBe(200);

      expect(
        response.headers["access-control-allow-origin"],
      ).toBe(origin);

      expect(
        response.headers["access-control-allow-credentials"],
      ).toBe("true");
    });

    it("does not allow another browser origin", async () => {
      const response = await getApp().inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:9999",
        },
      });

      expect(response.statusCode).toBe(200);

      expect(
        response.headers["access-control-allow-origin"],
      ).toBeUndefined();
    });

    it.each([
      "http://localhost:5173",
      "https://web.notliner.lol",
    ])(
      "allows authenticated preflight from: %s",
      async (origin) => {
        const response = await getApp().inject({
          method: "OPTIONS",
          url: "/auth/me",
          headers: {
            origin,
            "access-control-request-method": "GET",
            "access-control-request-headers": "authorization",
          },
        });

        expect(response.statusCode).toBe(204);

        expect(
          response.headers["access-control-allow-origin"],
        ).toBe(origin);

        expect(
          response.headers["access-control-allow-credentials"],
        ).toBe("true");

        expect(
          response.headers["access-control-allow-headers"],
        ).toContain("authorization");
      },
    );
  });

  describe("Single configured origin", () => {
    const getApp = setupCorsApp("http://localhost:5173");

    it("supports a single configured origin", async () => {
      const response = await getApp().inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:5173",
        },
      });

      expect(response.statusCode).toBe(200);

      expect(
        response.headers["access-control-allow-origin"],
      ).toBe("http://localhost:5173");
    });
  });

  describe("Empty configured origins", () => {
    const getApp = setupCorsApp(" , ");

    it("rejects authentication requests when no origins are configured", async () => {
      const response = await getApp().inject({
        method: "POST",
        url: "/auth/logout",
        headers: { origin: "http://localhost:5173" },
        payload: {},
      });

      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        code: "CSRF_ORIGIN_FORBIDDEN",
      });
      expect(response.headers["set-cookie"]).toBeUndefined();
    });


    it("does not enable CORS when origins are empty", async () => {
      const response = await getApp().inject({
        method: "GET",
        url: "/health",
        headers: {
          origin: "http://localhost:5173",
        },
      });

      expect(response.statusCode).toBe(200);

      expect(
        response.headers["access-control-allow-origin"],
      ).toBeUndefined();
    });
  });
});

describe("CORS origin configuration", () => {
  it.each([
    "*",
    "null",
    "https://web.notliner.lol/",
    "https://web.notliner.lol/path",
    "https://web.notliner.lol?query=1",
    "https://user:password@web.notliner.lol",
    "file:///tmp/test",
    "not-an-origin",
    "http://localhost:5173,*",
  ])("rejects invalid origin configuration: %s", async (origin) => {
    vi.stubEnv("CORS_ORIGIN", origin);
    vi.resetModules();

    try {
      await expect(import("../../src/config/env.js")).rejects.toThrow(
        "CORS_ORIGIN must contain valid HTTP(S) origins",
      );
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});
