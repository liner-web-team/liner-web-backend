//Проверяет общие счётчики Rate Limiting между экземплярами сервера.

import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../../src/app.js";
import { AuthError } from "../../src/application/errors/auth.error.js";
import type { AuthService } from "../../src/application/interfaces/services/auth-service.interface.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<
    typeof import("../../src/config/env.js")
  >();

  const redisMode = process.env.TEST_REDIS_MODE ?? "standalone";

  if (redisMode !== "standalone" && redisMode !== "cluster") {
    throw new Error("Invalid TEST_REDIS_MODE");
  }
  const protocol =
    process.env.TEST_REDIS_TLS === "1" ? "rediss" : "redis";

  const port = redisMode === "cluster" ? 16381 : 16380;
  return {
    env: {
      ...original.env,
      signupNetworkSecret: "1a".repeat(32),
      corsOrigins: ["http://localhost:5173"],
      authRateLimitStore: "redis",
      redisMode,
      redisUrl: `${protocol}://127.0.0.1:${port}`,
    },
  };
});

//Создаёт независимый тестовый IP-адрес.
function createTestIp(): string {
  const prefix = randomBytes(4).toString("hex");

  return `2001:db8:${prefix.slice(0, 4)}:${prefix.slice(4)}::1`;
}

//Отправляет запрос входа через указанный экземпляр сервера.
function attemptLogin(
  app: FastifyInstance,
  email: string,
  remoteAddress: string,
) {
  return app.inject({
    method: "POST",
    url: "/auth/login",
    remoteAddress,
    headers: {
      origin: "http://localhost:5173",
    },
    payload: {
      email,
      password: "TestPassword123!",
    },
  });
}

describe("Distributed auth rate limiting", () => {
  it.skipIf(process.env.RUN_REDIS_AUTH_TEST !== "1")(
    "shares IP and account limits across two backend instances",
    async () => {
      const first = buildApp();
      const second = buildApp();

      const login = vi.fn<AuthService["login"]>()
        .mockRejectedValue(
          new AuthError(
            "Invalid email or password",
            "INVALID_CREDENTIALS",
          ),
        );

      try {
        await Promise.all([first.ready(), second.ready()]);

        first.diContainer.register({
          authService: asValue({ login }),
        });

        second.diContainer.register({
          authService: asValue({ login }),
        });

        const email = `${randomUUID()}@example.com`;
        const firstIp = createTestIp();
        const secondIp = createTestIp();

        //Проверяет общий счётчик попыток по email.
        for (let i = 0; i < 10; i++) {
          const app = i % 2 === 0 ? first : second;
          const ip = i % 2 === 0 ? firstIp : secondIp;

          const response = await attemptLogin(app, email, ip);

          expect(response.statusCode).toBe(401);
        }

        const accountLimit = await attemptLogin(
          second,
          email.toUpperCase(),
          createTestIp(),
        );

        expect(accountLimit.statusCode).toBe(429);

        expect(accountLimit.json()).toMatchObject({
          code: "RATE_LIMITED",
        });

        expect(Number(accountLimit.headers["retry-after"]))
          .toBeGreaterThan(0);

        //Проверяет общий счётчик попыток по IP.
        const sharedIp = createTestIp();

        for (let i = 0; i < 20; i++) {
          const app = i % 2 === 0 ? first : second;

          const response = await attemptLogin(
            app,
            `${randomUUID()}@example.com`,
            sharedIp,
          );

          expect(response.statusCode).toBe(401);
        }

        const ipLimit = await attemptLogin(
          first,
          `${randomUUID()}@example.com`,
          sharedIp,
        );

        expect(ipLimit.statusCode).toBe(429);

        expect(ipLimit.json()).toMatchObject({
          code: "RATE_LIMITED",
        });

        expect(Number(ipLimit.headers["retry-after"]))
          .toBeGreaterThan(0);

        expect(login).toHaveBeenCalledTimes(30);
      } finally {
        await Promise.all([first.close(), second.close()]);
      }
    },
  );
});

describe("Distributed registration rate limiting", () => {
  it.skipIf(process.env.RUN_REDIS_AUTH_TEST !== "1")(
    "shares registration limits across two backend instances",
    async () => {
      const first = buildApp();
      const second = buildApp();

      const register = vi.fn<AuthService["register"]>()
        .mockResolvedValue({ userId: "test-user" });

      function attempt(
        app: FastifyInstance,
        remoteAddress: string,
      ) {
        return app.inject({
          method: "POST",
          url: "/auth/register",
          remoteAddress,
          headers: {
            origin: "http://localhost:5173",
          },
          payload: {
            email: "test@example.com",
            password: "TestPassword123!",
            username: "test_user",
            displayName: "Test User",
          },
        });
      }

      try {
        await Promise.all([first.ready(), second.ready()]);

        first.diContainer.register({
          authService: asValue({ register }),
        });

        second.diContainer.register({
          authService: asValue({ register }),
        });

        const sharedIp = createTestIp();

        const responses = await Promise.all(
          Array.from({ length: 10 }, (_, index) =>
            attempt(index % 2 === 0 ? first : second, sharedIp),
          ),
        );

        expect(
          responses.filter((r) => r.statusCode === 201),
        ).toHaveLength(5);

        expect(
          responses.filter((r) => r.statusCode === 429),
        ).toHaveLength(5);

        expect(register).toHaveBeenCalledTimes(5);

        const otherIp = await attempt(second, createTestIp());

        expect(otherIp.statusCode).toBe(201);
        expect(register).toHaveBeenCalledTimes(6);
      } finally {
        await Promise.all([first.close(), second.close()]);
      }
    },
    20000,
  );
});
