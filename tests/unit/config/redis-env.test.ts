//Проверяет конфигурацию Redis и обязательное TLS в production.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("Redis configuration", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("AUTH_RATE_LIMIT_STORE", "redis");
    vi.stubEnv("REDIS_MODE", undefined);
    vi.stubEnv("REDIS_URL", "redis://127.0.0.1:16381");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("uses standalone mode by default", async () => {
    const { env } = await import("../../../src/config/env.js");

    expect(env.redisMode).toBe("standalone");
  });

  it("allows local cluster without TLS", async () => {
    vi.stubEnv("REDIS_MODE", "cluster");

    const { env } = await import("../../../src/config/env.js");

    expect(env.redisMode).toBe("cluster");
  });

  it("allows production cluster with TLS", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("REDIS_MODE", "cluster");
    vi.stubEnv("REDIS_URL", "rediss://cache.example.com:6379");

    const { env } = await import("../../../src/config/env.js");

    expect(env.redisMode).toBe("cluster");
  });

  it("rejects production cluster without TLS", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("REDIS_MODE", "cluster");

    await expect(import("../../../src/config/env.js"))
      .rejects.toThrow("Production Redis Cluster requires TLS");
  });

  it("rejects unsupported Redis mode", async () => {
    vi.stubEnv("REDIS_MODE", "invalid");

    await expect(import("../../../src/config/env.js"))
      .rejects.toThrow("REDIS_MODE must be standalone or cluster");
  });

  it.each([
    "redis://127.0.0.1:16381/1",
    "redis://127.0.0.1:16381?invalid=true",
    "redis://127.0.0.1:16381#invalid",
  ])("rejects invalid cluster URL: %s", async (url) => {
    vi.stubEnv("REDIS_MODE", "cluster");
    vi.stubEnv("REDIS_URL", url);

    await expect(import("../../../src/config/env.js"))
      .rejects.toThrow("Invalid Redis Cluster URL");
  });
});