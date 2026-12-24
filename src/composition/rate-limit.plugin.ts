//Подключение Rate Limiting и управление соединением Redis.

import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { Redis } from "ioredis";

import { env } from "../config/env.js";
import { AppError } from "../presentation/errors/app-error.js";

const rateLimitPlugin: FastifyPluginAsync = async (app) => {
  let redis: Redis | undefined;

  //Создаёт Redis-клиент только при выбранном Redis-хранилище.
  if (env.authRateLimitStore === "redis") {
    const client = new Redis(env.redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 5000,
      commandTimeout: 3000,
      autoResendUnfulfilledCommands: false,
    });

    client.on("error", () => {
      app.log.warn("Rate limiting Redis connection error");
    });

    try {
      await client.connect();
    } catch {
      client.disconnect();

      throw new Error(
        "Unable to connect to rate limiting Redis",
      );
    }

    redis = client;

    //Закрывает соединение при остановке приложения.
    app.addHook("onClose", async () => {
      client.disconnect();
    });
  }

  //Регистрирует механизм ограничения запросов.
  await app.register(rateLimit, {
    global: false,
    skipOnError: false,
    nameSpace: "liner-web-auth-rate-limit:",

    ...(redis ? { redis } : {}),

    errorResponseBuilder: () =>
      new AppError(
        "Too many requests",
        429,
        "RATE_LIMITED",
      ),
  });
};

export default fp(rateLimitPlugin, {
  name: "rate-limit",
});