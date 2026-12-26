//Реализует кеш с поддержкой Redis Standalone и Redis Cluster.

import { promisify } from "node:util";
import { gzip, gunzip } from "node:zlib";

import type { RedisClient } from "./redis-client.js";

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

const DEFAULT_TTL_SECONDS = 3600;
const COMPRESS_FROM_BYTES = 1024;
const CACHE_KEY_PREFIX = "liner-web-cache:";

export interface CacheEntry<T> {
  value: T;
  isStale: boolean;
}

//Контракт кеширования данных внешних сервисов.
export interface CacheStore {
  get<T>(key: string): Promise<T | undefined>;

  getEntry<T>(
    key: string,
  ): Promise<CacheEntry<T> | undefined>;

  getMany<T>(keys: string[]): Promise<Map<string, T>>;

  set(
    key: string,
    value: unknown,
    ttlSeconds?: number | null,
    staleTtlSeconds?: number,
  ): Promise<void>;
}

type CacheRedisClient = Pick<
  RedisClient,
  "getBuffer" | "set"
>;

export class RedisCache implements CacheStore {
  constructor(
    private readonly redis: CacheRedisClient,
    private readonly namespace: string,
  ) {}

  //Формирует ключ с изоляцией кеша каждого сервиса.
  private fullKey(key: string): string {
    return `${CACHE_KEY_PREFIX}${this.namespace}:${key}`;
  }

  //Возвращает сохранённое значение.
  async get<T>(key: string): Promise<T | undefined> {
    return (await this.getEntry<T>(key))?.value;
  }

  //Возвращает значение и признак его устаревания.
  async getEntry<T>(
    key: string,
  ): Promise<CacheEntry<T> | undefined> {
    const raw = await this.redis.getBuffer(
      this.fullKey(key),
    );

    if (raw === null) {
      return undefined;
    }

    try {
      const isCompressed =
        raw.length > 2 &&
        raw[0] === 0x1f &&
        raw[1] === 0x8b;

      const json = isCompressed
        ? (await gunzipAsync(raw)).toString("utf8")
        : raw.toString("utf8");

      const stored: unknown = JSON.parse(json);

      if (
        typeof stored !== "object" ||
        stored === null ||
        !("v" in stored) ||
        !("f" in stored) ||
        typeof stored.f !== "number"
      ) {
        return undefined;
      }

      return {
        value: stored.v as T,
        isStale: Date.now() >= stored.f,
      };
    } catch {
      return undefined;
    }
  }

  //Читает несколько ключей без многоключевых команд Redis Cluster.
  async getMany<T>(
    keys: string[],
  ): Promise<Map<string, T>> {
    const entries = await Promise.all(
      keys.map(async (key) => ({
        key,
        entry: await this.getEntry<T>(key),
      })),
    );

    const result = new Map<string, T>();

    for (const { key, entry } of entries) {
      if (entry !== undefined) {
        result.set(key, entry.value);
      }
    }

    return result;
  }

  //Сохраняет значение с TTL и временем актуальности.
  async set(
    key: string,
    value: unknown,
    ttlSeconds?: number | null,
    staleTtlSeconds?: number,
  ): Promise<void> {
    const hardTtl = Math.max(
      1,
      Math.floor(ttlSeconds ?? DEFAULT_TTL_SECONDS),
    );

    const freshTtl =
      staleTtlSeconds !== undefined &&
      staleTtlSeconds < hardTtl
        ? Math.max(0, Math.floor(staleTtlSeconds))
        : hardTtl;

    const json = JSON.stringify({
      v: value ?? null,
      f: ttlSeconds === null
        ? Number.MAX_SAFE_INTEGER
        : Date.now() + freshTtl * 1000,
    });

    //Сжимает крупные значения перед сохранением.
    const payload =
      Buffer.byteLength(json) >= COMPRESS_FROM_BYTES
        ? await gzipAsync(json, { level: 6 })
        : json;

    if (ttlSeconds === null) {
      await this.redis.set(
        this.fullKey(key),
        payload,
      );

      return;
    }

    await this.redis.set(
      this.fullKey(key),
      payload,
      "EX",
      hardTtl,
    );
  }
}