//Ограничивает количество обращений к локальному каталогу
//для каждого авторизованного пользователя.

import type { RedisClient } from "../../redis/redis-client.js";

import { UpstreamError } from "../../../application/errors/upstream.error.js";

const WINDOW_SECONDS = 60;

//Атомарно увеличивает счётчик и устанавливает срок его действия.
const RATE_LIMIT_SCRIPT = `
  local count = redis.call("INCR", KEYS[1])

  if count == 1 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
  end

  local ttl = redis.call("TTL", KEYS[1])

  if ttl < 0 then
    redis.call("EXPIRE", KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
  end

  return { count, ttl }
`;

export function createCatalogRateLimit(
  redis: RedisClient,
  maxRequests: number,
) {
  return async function checkCatalogRateLimit(
    userId: string,
  ): Promise<void> {
    const key = `liner-web-rate-limit:catalog:${userId}`;

    let result: unknown;

    try {
      result = await redis.eval(
        RATE_LIMIT_SCRIPT,
        1,
        key,
        WINDOW_SECONDS,
      );
    } catch {
      throw new UpstreamError(
        "Catalog rate limiting unavailable",
        "UPSTREAM_ERROR",
      );
    }

    if (
      !Array.isArray(result) ||
      result.length !== 2 ||
      !Number.isSafeInteger(result[0]) ||
      !Number.isSafeInteger(result[1]) ||
      result[0] < 1 ||
      result[1] < 0
    ) {
      throw new UpstreamError(
        "Invalid catalog rate limit response",
        "UPSTREAM_ERROR",
      );
    }

    const [count, ttl] = result;

    if (count > maxRequests) {
      throw new UpstreamError(
        "Too many catalog requests",
        "RATE_LIMITED",
        String(Math.max(1, ttl)),
      );
    }
  };
}