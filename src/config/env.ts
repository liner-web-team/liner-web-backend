import { isIP } from "node:net";

//Централизованно предоставляет настройки приложения.
const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "3000");

//Список разрешённых origins для браузерных запросов.
const corsOrigins = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin !== "");

//Разрешает только точные HTTP(S) origins.
for (const origin of corsOrigins) {
  let parsed: URL;

  try {
    parsed = new URL(origin);
  } catch {
    throw new Error(
      "CORS_ORIGIN must contain valid HTTP(S) origins",
    );
  }

  if (
    (parsed.protocol !== "http:" &&
      parsed.protocol !== "https:") ||
    origin !== parsed.origin
  ) {
    throw new Error(
      "CORS_ORIGIN must contain valid HTTP(S) origins",
    );
  }
}

//Настройки внешнего Catalog API.
const linerCatalogApiBaseUrl =
  process.env.LINER_CATALOG_API_BASE_URL?.trim() ?? "";

const linerCatalogApiKey =
  process.env.LINER_CATALOG_API_KEY?.trim() ?? "";

//Определяет способ подключения музыкального каталога.
const catalogMode =
  process.env.CATALOG_MODE?.trim() ?? "remote";

if (catalogMode !== "remote" && catalogMode !== "local") {
  throw new Error("CATALOG_MODE must be remote or local");
}

//Настройки внешнего Lyrics API.
const linerLyricsApiBaseUrl =
  process.env.LINER_LYRICS_API_BASE_URL?.trim() ?? "";

const linerLyricsApiKey =
  process.env.LINER_LYRICS_API_KEY?.trim() ?? "";

//Настройки базы данных и JWT.
const databaseUrl =
  process.env.DATABASE_URL?.trim() ?? "";

const jwtSecret =
  process.env.JWT_SECRET?.trim() ?? "";

const signupNetworkSecret =
  process.env.SIGNUP_NETWORK_SECRET?.trim() ?? "";

//Проверяет настройки HTTP-сервера.
if (host.trim() === "") {
  throw new Error("HOST must not be empty");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(
    "PORT must be an integer between 1 and 65535",
  );
}

//Настройки хранилища счётчиков ограничения запросов.
const authRateLimitStore =
  process.env.AUTH_RATE_LIMIT_STORE?.trim() ??
  (process.env.NODE_ENV === "production"
    ? "redis"
    : "memory");

//Настройки общего Redis-клиента.
const redisUrl =
  process.env.REDIS_URL?.trim() ?? "";

const redisMode =
  process.env.REDIS_MODE?.trim() ?? "standalone";

if (
  authRateLimitStore !== "memory" &&
  authRateLimitStore !== "redis"
) {
  throw new Error(
    "AUTH_RATE_LIMIT_STORE must be memory or redis",
  );
}

if (
  redisMode !== "standalone" &&
  redisMode !== "cluster"
) {
  throw new Error(
    "REDIS_MODE must be standalone or cluster",
  );
}

//Требует Redis для ограничения авторизации в production.
if (
  process.env.NODE_ENV === "production" &&
  authRateLimitStore !== "redis"
) {
  throw new Error(
    "Production requires Redis for authentication rate limiting",
  );
}

//Проверяет Redis URL, если Redis требуется приложению.
if (
  authRateLimitStore === "redis" ||
  catalogMode === "local"
) {
  let parsed: URL;

  try {
    parsed = new URL(redisUrl);
  } catch {
    throw new Error(
      "REDIS_URL must be a valid Redis URL",
    );
  }

  if (
    !parsed.hostname ||
    (parsed.protocol !== "redis:" &&
      parsed.protocol !== "rediss:")
  ) {
    throw new Error(
      "REDIS_URL must be a valid Redis URL",
    );
  }

  //Проверяет дополнительные требования кластерного режима.
  if (redisMode === "cluster") {
    if (
      !["", "/", "/0"].includes(parsed.pathname) ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("Invalid Redis Cluster URL");
    }

    //Требует защищённое соединение с Redis Cluster в production.
    if (
      process.env.NODE_ENV === "production" &&
      parsed.protocol !== "rediss:"
    ) {
      throw new Error(
        "Production Redis Cluster requires TLS",
      );
    }
  }
}

//Максимальное количество запросов каталога на пользователя в минуту.
const catalogRatePerMinute = Number(
  process.env.CATALOG_RATE_PER_MINUTE ?? "120",
);

if (
  !Number.isSafeInteger(catalogRatePerMinute) ||
  catalogRatePerMinute < 1
) {
  throw new Error(
    "CATALOG_RATE_PER_MINUTE must be a positive integer",
  );
}

//Определяет список доверенных прокси.
const trustedProxies = (
  process.env.TRUSTED_PROXIES ?? ""
)
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

//Проверяет корректность IP-адресов и CIDR-подсетей.
for (const proxy of trustedProxies) {
  const [address = "", prefix, ...rest] = proxy.split("/");
  const version = isIP(address);

  if (version === 0 || rest.length > 0) {
    throw new Error(
      "Invalid TRUSTED_PROXIES configuration",
    );
  }

  if (prefix !== undefined) {
    const length = Number(prefix);
    const maxLength = version === 4 ? 32 : 128;

    if (
      !/^\d+$/.test(prefix) ||
      length < 1 ||
      length > maxLength
    ) {
      throw new Error("Invalid trusted proxy CIDR");
    }
  }
}

//Экспортирует проверенную конфигурацию приложения.
export const env = {
  host,
  port,
  corsOrigins,
  linerCatalogApiBaseUrl,
  linerCatalogApiKey,
  catalogMode,
  catalogRatePerMinute,
  linerLyricsApiBaseUrl,
  linerLyricsApiKey,
  databaseUrl,
  jwtSecret,
  signupNetworkSecret,
  authRateLimitStore,
  redisUrl,
  redisMode,
  trustedProxies,
} as const;