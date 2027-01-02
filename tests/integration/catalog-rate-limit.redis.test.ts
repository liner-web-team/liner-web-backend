//Проверяет распределённое ограничение запросов каталога.

import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import {
  createRedisClient,
  type RedisClient,
} from "../../src/infrastructure/redis/redis-client.js";

import { createCatalogRateLimit } from "../../src/infrastructure/integrations/local-catalog/catalog-rate-limit.js";

const enabled = process.env.RUN_REDIS_CATALOG_TEST === "1";

describe.runIf(enabled)("Catalog rate limiting with Redis", () => {
  let firstRedis: RedisClient;
  let secondRedis: RedisClient;

  const redisUrl = "redis://127.0.0.1:6380";

  beforeAll(async () => {
    firstRedis = createRedisClient(redisUrl, "standalone");
    secondRedis = createRedisClient(redisUrl, "standalone");

    await Promise.all([
      firstRedis.connect(),
      secondRedis.connect(),
    ]);
  });

  afterAll(() => {
    firstRedis?.disconnect();
    secondRedis?.disconnect();
  });

  it("allows requests within the configured limit", async () => {
    const limit = createCatalogRateLimit(firstRedis, 3);
    const userId = randomUUID();

    for (let i = 0; i < 3; i++) {
      await expect(limit(userId)).resolves.toBeUndefined();
    }
  });

  it("rejects requests exceeding the limit", async () => {
    const limit = createCatalogRateLimit(firstRedis, 2);
    const userId = randomUUID();

    await limit(userId);
    await limit(userId);

    await expect(limit(userId)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfter: expect.stringMatching(/^[1-9]\d*$/),
    });
  });

  it("isolates counters between users", async () => {
    const limit = createCatalogRateLimit(firstRedis, 1);

    const firstUser = randomUUID();
    const secondUser = randomUUID();

    await limit(firstUser);

    await expect(limit(firstUser)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });

    await expect(limit(secondUser)).resolves.toBeUndefined();
  });

  it("shares counters across two backend instances", async () => {
    const firstLimit = createCatalogRateLimit(firstRedis, 2);
    const secondLimit = createCatalogRateLimit(secondRedis, 2);

    const userId = randomUUID();

    await firstLimit(userId);
    await secondLimit(userId);

    await expect(firstLimit(userId)).rejects.toMatchObject({
      code: "RATE_LIMITED",
    });
  });

  it("enforces the limit under concurrent requests", async () => {
    const firstLimit = createCatalogRateLimit(firstRedis, 5);
    const secondLimit = createCatalogRateLimit(secondRedis, 5);

    const userId = randomUUID();

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        index % 2 === 0
          ? firstLimit(userId)
          : secondLimit(userId),
      ),
    );

    const allowed = results.filter(
      (result) => result.status === "fulfilled",
    );

    const rejected = results.filter(
      (result) => result.status === "rejected",
    );

    expect(allowed).toHaveLength(5);
    expect(rejected).toHaveLength(15);

    for (const result of rejected) {
      expect(result.reason).toMatchObject({
        code: "RATE_LIMITED",
      });
    }
  });

  it("sets a 60-second expiration on the counter", async () => {
    const limit = createCatalogRateLimit(firstRedis, 5);
    const userId = randomUUID();

    await limit(userId);

    const ttl = await firstRedis.ttl(
      `liner-web-rate-limit:catalog:${userId}`,
    );

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });
});