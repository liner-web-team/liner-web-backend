//Получение и обновление OAuth-токенов приложения SoundCloud.

import axios, { isAxiosError } from "axios";

import { PlaybackUnavailableError } from "../../../../application/errors/playback.error.js";

//Настройки авторизации приложения SoundCloud.
interface SoundCloudTokenProviderOptions {
  clientId: string;
  clientSecret: string;
}

//Контракт ответа сервера авторизации SoundCloud.
interface SoundCloudTokenApiDto {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

//Состояние сохранённого OAuth-токена.
interface CachedSoundCloudToken {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

const TOKEN_URL = "https://secure.soundcloud.com/oauth/token";

const TOKEN_REFRESH_BUFFER_MS = 60_000;

//Создаёт поставщика OAuth-токенов SoundCloud.
export function createSoundCloudTokenProvider(
  options: SoundCloudTokenProviderOptions,
): () => Promise<string> {
  const clientId = options.clientId.trim();
  const clientSecret = options.clientSecret.trim();

  let cachedToken: CachedSoundCloudToken | null = null;

  let pendingRequest: Promise<string> | null = null;

  //Получает новый токен или обновляет существующий.
  async function requestToken(): Promise<string> {
    if (!clientId || !clientSecret) {
      throw new PlaybackUnavailableError();
    }

    const refreshToken = cachedToken?.refreshToken;

    const body = new URLSearchParams();

    if (refreshToken) {
      body.set("grant_type", "refresh_token");
      body.set("refresh_token", refreshToken);
      body.set("client_id", clientId);
      body.set("client_secret", clientSecret);
    } else {
      body.set("grant_type", "client_credentials");
    }

    const requestedAt = Date.now();

    try {
      const response = await axios.post<SoundCloudTokenApiDto>(
        TOKEN_URL,
        body.toString(),
        {
          timeout: 10_000,
          maxRedirects: 0,

          headers: {
            Accept: "application/json",
            "Content-Type":
              "application/x-www-form-urlencoded",
          },

          ...(!refreshToken
            ? {
                auth: {
                  username: clientId,
                  password: clientSecret,
                },
              }
            : {}),
        },
      );

      const data = response.data;

      //Проверяет корректность ответа сервера авторизации.
      if (
        !data ||
        typeof data.access_token !== "string" ||
        !data.access_token.trim() ||
        typeof data.refresh_token !== "string" ||
        !data.refresh_token.trim() ||
        !Number.isFinite(data.expires_in) ||
        data.expires_in <= 0
      ) {
        throw new PlaybackUnavailableError();
      }

      const lifetimeMs = data.expires_in * 1000;

      const refreshBufferMs = Math.min(
        TOKEN_REFRESH_BUFFER_MS,
        lifetimeMs / 10,
      );

      cachedToken = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        expiresAt:
          requestedAt + lifetimeMs - refreshBufferMs,
      };

      return cachedToken.accessToken;
    } catch (error: unknown) {
      //Удаляет недействительный Refresh Token.
      if (
        refreshToken &&
        isAxiosError<{ error?: string }>(error) &&
        error.response?.data?.error === "invalid_grant"
      ) {
        cachedToken = null;
      }

      //Не передаёт наружу секреты и данные запроса.
      throw new PlaybackUnavailableError();
    }
  }

  //Возвращает действующий токен доступа.
  return async function getAccessToken(): Promise<string> {
    if (
      cachedToken &&
      cachedToken.expiresAt > Date.now()
    ) {
      return cachedToken.accessToken;
    }

    //Предотвращает одновременные запросы новых токенов.
    if (!pendingRequest) {
      pendingRequest = requestToken().finally(() => {
        pendingRequest = null;
      });
    }

    return pendingRequest;
  };
}