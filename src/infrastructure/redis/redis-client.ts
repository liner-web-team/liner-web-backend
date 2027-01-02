//Создаёт Redis-клиент для инфраструктурных сервисов LINER.

import { Redis, Cluster, type ClusterOptions } from "ioredis";

export type RedisClient = Redis | Cluster;

export type RedisMode = "standalone" | "cluster";

const redisOptions = {
  maxRetriesPerRequest: 1,
  connectTimeout: 5000,
  commandTimeout: 3000,
  autoResendUnfulfilledCommands: false,
};

//Создаёт Redis-клиент согласно конфигурации подключения.
export function createRedisClient(
  redisUrl: string,
  redisMode: RedisMode,
): RedisClient {
  if (redisMode === "standalone") {
    return new Redis(redisUrl, {
      ...redisOptions,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
  }

  const url = new URL(redisUrl);
  const useTls = url.protocol === "rediss:";

  //Сохраняет DNS-имена узлов для проверки TLS-сертификатов.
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