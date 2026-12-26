//Проверяет кеширование музыкального каталога на реальном Redis.

import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  createRedisClient,
  type RedisClient,
} from "../../src/infrastructure/redis/redis-client.js";

import { RedisCache } from "../../src/infrastructure/redis/redis-cache.js";

import { CatalogCache } from "../../src/infrastructure/integrations/local-catalog/modules/catalog/catalog-cache.js";

import { noopLogger } from "../../src/infrastructure/integrations/local-catalog/platform/shared/logger/index.js";

const enabled = process.env.RUN_REDIS_CATALOG_TEST === "1";

describe.runIf(enabled)("Catalog cache with Redis", () => {
  let redis: RedisClient;
  let cache: RedisCache;
  let catalogCache: CatalogCache;

  const namespace = `catalog-test:${randomUUID()}`;

  const policy = {
    freshSeconds: 30,
    ttlSeconds: 60,
  };

  beforeAll(async () => {
    redis = createRedisClient(
      "redis://127.0.0.1:6380",
      "standalone",
    );

    await redis.connect();

    cache = new RedisCache(redis, namespace);

    catalogCache = new CatalogCache(
      cache,
      redis,
      noopLogger,
    );
  });

  afterAll(() => {
    redis?.disconnect();
  });

  it("stores and retrieves catalog data", async () => {
    const key = randomUUID();

    const value = {
      id: "sc:123456",
      title: "Test Track",
    };

    await cache.set(key, value, 60);

    await expect(cache.get(key)).resolves.toEqual(value);
  });

  it("returns undefined for missing entries", async () => {
    await expect(
      cache.get(randomUUID()),
    ).resolves.toBeUndefined();
  });

  it("stores and retrieves compressed data", async () => {
    const key = randomUUID();

    const value = {
      description: "LINER".repeat(1000),
    };

    await cache.set(key, value, 60);

    const raw = await redis.getBuffer(
      `liner-web-cache:${namespace}:${key}`,
    );

    expect(raw?.[0]).toBe(0x1f);
    expect(raw?.[1]).toBe(0x8b);

    await expect(cache.get(key)).resolves.toEqual(value);
  });

  it("preserves cached null values", async () => {
    const key = randomUUID();

    await cache.set(key, null, 60);

    await expect(cache.get(key)).resolves.toBeNull();
  });

  it("retrieves multiple cached entries", async () => {
    const first = randomUUID();
    const second = randomUUID();
    const missing = randomUUID();

    await cache.set(first, "Track A", 60);
    await cache.set(second, "Track B", 60);

    const result = await cache.getMany<string>([
      first,
      second,
      missing,
    ]);

    expect(result.size).toBe(2);
    expect(result.get(first)).toBe("Track A");
    expect(result.get(second)).toBe("Track B");
    expect(result.has(missing)).toBe(false);
  });

  it("avoids repeated provider requests", async () => {
    const key = `search:${randomUUID()}`;

    const load = vi.fn(async () => ({
      value: [{ id: "sc:123456", title: "Track" }],
    }));

    const first = await catalogCache.serve(
      key,
      policy,
      load,
    );

    const second = await catalogCache.serve(
      key,
      policy,
      load,
    );

    expect(first).toEqual(second);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent provider requests", async () => {
    const key = `search:${randomUUID()}`;

    const load = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));

      return {
        value: [{ id: "sc:123456", title: "Track" }],
      };
    });

    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        catalogCache.serve(key, policy, load),
      ),
    );

    expect(results).toHaveLength(20);
    expect(load).toHaveBeenCalledTimes(1);

    for (const result of results) {
      expect(result).toEqual([
        { id: "sc:123456", title: "Track" },
      ]);
    }
  });

  it("does not cache failed provider requests", async () => {
    const key = `search:${randomUUID()}`;

    const load = vi.fn(async () => {
      throw new Error("Provider unavailable");
    });

    await expect(
      catalogCache.serve(key, policy, load),
    ).rejects.toThrow("Provider unavailable");

    await expect(
      catalogCache.serve(key, policy, load),
    ).rejects.toThrow("Provider unavailable");

    expect(load).toHaveBeenCalledTimes(2);
  });
});