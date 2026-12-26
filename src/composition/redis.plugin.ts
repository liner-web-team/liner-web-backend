//Управляет жизненным циклом общего Redis-клиента приложения.

import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";

import { env } from "../config/env.js";

import {
  createRedisClient,
  type RedisClient,
} from "../infrastructure/redis/redis-client.js";

declare module "fastify" {
  interface FastifyInstance {
    redis: RedisClient | null;
  }
}

const redisPlugin: FastifyPluginAsync = async (app) => {
  const required =
    env.authRateLimitStore === "redis" ||
    env.catalogMode === "local";

  if (!required) {
    app.decorate<RedisClient | null>("redis", null);
    return;
  }

  const client = createRedisClient(
    env.redisUrl,
    env.redisMode,
  );

  client.on("error", () => {
    app.log.warn("Redis connection error");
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

    throw new Error("Unable to connect to Redis");
  } finally {
    if (startupTimer) {
      clearTimeout(startupTimer);
    }
  }

  app.decorate<RedisClient | null>("redis", client);

  //Закрывает соединение при остановке приложения.
  app.addHook("onClose", async () => {
    client.disconnect();
  });
};

export default fp(redisPlugin, {
  name: "redis",
});