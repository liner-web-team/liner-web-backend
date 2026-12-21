//централизованно предоставляет настройки приложения, полученные из переменных окружения.
const host = process.env.HOST ?? "127.0.0.1";

const port = Number(process.env.PORT ?? "3000");
// Список разрешённых origins для браузерных запросов.
const corsOrigins = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin !== "");

//Разрешает только точные HTTP(S) origins без путей и специальных значений.
for (const origin of corsOrigins) {
  let parsed: URL;

  try {
    parsed = new URL(origin);
  } catch {
    throw new Error("CORS_ORIGIN must contain valid HTTP(S) origins");
  }

  if (
    (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
    origin !== parsed.origin
  ) {
    throw new Error("CORS_ORIGIN must contain valid HTTP(S) origins");
  }
}

const linerCatalogApiBaseUrl = process.env.LINER_CATALOG_API_BASE_URL?.trim() ?? "";
const linerCatalogApiKey = process.env.LINER_CATALOG_API_KEY?.trim() ?? "";
const linerLyricsApiBaseUrl = process.env.LINER_LYRICS_API_BASE_URL?.trim() ?? "";
const linerLyricsApiKey = process.env.LINER_LYRICS_API_KEY?.trim() ?? "";
const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const jwtSecret = process.env.JWT_SECRET?.trim() ?? "";

if (host.trim() === "") {
  throw new Error("HOST must not be empty");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

export const env = {
  host,
  port,
  corsOrigins,
  linerCatalogApiBaseUrl,
  linerCatalogApiKey,
  linerLyricsApiBaseUrl,
  linerLyricsApiKey,
  databaseUrl,
  jwtSecret,
} as const;
