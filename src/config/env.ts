//Централизованно предоставляет настройки приложения из переменных окружения.

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "3000");

//Список разрешённых origins для браузерных запросов.
const corsOrigins = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin !== "");

//Настройки Liner Catalog API.
const linerCatalogApiBaseUrl =
  process.env.LINER_CATALOG_API_BASE_URL?.trim() ?? "";

const linerCatalogApiKey =
  process.env.LINER_CATALOG_API_KEY?.trim() ?? "";

//Настройки Liner Lyrics API.
const linerLyricsApiBaseUrl =
  process.env.LINER_LYRICS_API_BASE_URL?.trim() ?? "";

const linerLyricsApiKey =
  process.env.LINER_LYRICS_API_KEY?.trim() ?? "";

//Настройки базы данных и авторизации.
const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const jwtSecret = process.env.JWT_SECRET?.trim() ?? "";

//Настройки воспроизведения SoundCloud.
const soundCloudPlaybackMode =
  process.env.SOUNDCLOUD_PLAYBACK_MODE?.trim() ?? "embed";

const soundCloudClientId =
  process.env.SOUNDCLOUD_CLIENT_ID?.trim() ?? "";

const soundCloudClientSecret =
  process.env.SOUNDCLOUD_CLIENT_SECRET?.trim() ?? "";

//Валидация настроек сервера.
if (host.trim() === "") {
  throw new Error("HOST must not be empty");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535");
}

//Валидация режима воспроизведения SoundCloud.
if (
  soundCloudPlaybackMode !== "direct" &&
  soundCloudPlaybackMode !== "embed" &&
  soundCloudPlaybackMode !== "disabled"
) {
  throw new Error(
    "SOUNDCLOUD_PLAYBACK_MODE must be direct, embed or disabled",
  );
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
  soundCloudPlaybackMode,
  soundCloudClientId,
  soundCloudClientSecret,
} as const;