//Подключает механизм ограничения количества запросов.

import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";
import rateLimit from "@fastify/rate-limit";

import { env } from "../config/env.js";
import { AppError } from "../presentation/errors/app-error.js";

const rateLimitPlugin: FastifyPluginAsync = async (app) => {
  const redis =
    env.authRateLimitStore === "redis"
      ? app.redis
      : null;

  if (env.authRateLimitStore === "redis" && !redis) {
    throw new Error("Rate limiting Redis is not initialized");
  }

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
  dependencies: ["redis"],
});