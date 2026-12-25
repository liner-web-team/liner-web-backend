//Подключение Rate Limiting и управление соединением Redis.

import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { Redis, Cluster, type ClusterOptions } from "ioredis";

import { env } from "../config/env.js";
import { AppError } from "../presentation/errors/app-error.js";

const redisOptions = {
  maxRetriesPerRequest: 1,
  connectTimeout: 5000,
  commandTimeout: 3000,
  autoResendUnfulfilledCommands: false,
};

//Создаёт Redis-клиент согласно конфигурации окружения.
function createRedisClient(): Redis | Cluster {
  if (env.redisMode === "standalone") {
    return new Redis(env.redisUrl, {
      ...redisOptions,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
  }

  const url = new URL(env.redisUrl);
  const useTls = url.protocol === "rediss:";

  //Сохраняет DNS-имена узлов для проверки TLS-сертификатов AWS.
  const preserveDnsName: NonNullable<ClusterOptions["dnsLookup"]> =
    (address, callback) => callback(null, address);

  const options = {
    lazyConnect: true,
    enableOfflineQueue: false,
    scaleReads: "master",
    maxRedirections: 3,
    slotsRefreshTimeout: 5000,

    ...(useTls ? { dnsLookup: preserveDnsName } : {}),

    redisOptions: {
      ...redisOptions,

      ...(url.username
        ? { username: decodeURIComponent(url.username) }
        : {}),

      ...(url.password
        ? { password: decodeURIComponent(url.password) }
        : {}),

      ...(useTls
        ? { tls: { rejectUnauthorized: true } }
        : {}),
    },
  } satisfies ClusterOptions;

  return new Cluster(
    [
      {
        host: url.hostname.replace(/^\[|\]$/g, ""),
        port: Number(url.port || "6379"),
      },
    ],
    options,
  );
}

const rateLimitPlugin: FastifyPluginAsync = async (app) => {
  let redis: Redis | Cluster | undefined;

  //Создаёт Redis-клиент только при выбранном Redis-хранилище.
  if (env.authRateLimitStore === "redis") {
    const client = createRedisClient();

    client.on("error", () => {
      app.log.warn("Rate limiting Redis connection error");
    });

    let startupTimer: NodeJS.Timeout | undefined;

    try {
      await Promise.race([
        client.connect(),
        new Promise<never>((_, reject) => {
          startupTimer = setTimeout(() => {
            reject(new Error("Redis connection timeout"));
          }, 8000);
        }),
      ]);
    } catch {
      client.disconnect();

      throw new Error(
        "Unable to connect to rate limiting Redis",
      );
    } finally {
      if (startupTimer) {
        clearTimeout(startupTimer);
      }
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
