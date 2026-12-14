//Модульные тесты поставщика OAuth-токенов SoundCloud.

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import axios, { AxiosError } from "axios";

import { createSoundCloudTokenProvider } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud-token.provider.js";

import { PlaybackUnavailableError } from "../../../../../src/application/errors/playback.error.js";

//Тестовые настройки авторизации приложения.
const options = {
  clientId: "test-client-id",
  clientSecret: "test-client-secret",
};

const tokenUrl =
  "https://secure.soundcloud.com/oauth/token";

//Тестовый ответ сервера авторизации.
const tokenResponse = {
  access_token: "access-token-1",
  refresh_token: "refresh-token-1",
  expires_in: 3600,
};

//Тестовый ответ после обновления токена.
const refreshedTokenResponse = {
  access_token: "access-token-2",
  refresh_token: "refresh-token-2",
  expires_in: 3600,
};

describe("SoundCloudTokenProvider", () => {
  beforeEach(() => {
    vi.useFakeTimers();

    vi.setSystemTime(
      new Date("2026-01-01T00:00:00Z"),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("requests an access token using client credentials", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({
      data: tokenResponse,
    });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await expect(getAccessToken()).resolves.toBe(
      "access-token-1",
    );

    expect(post).toHaveBeenCalledTimes(1);

    expect(post).toHaveBeenCalledWith(
      tokenUrl,
      "grant_type=client_credentials",
      expect.objectContaining({
        timeout: 10_000,
        maxRedirects: 0,
        auth: {
          username: options.clientId,
          password: options.clientSecret,
        },
      }),
    );
  });

  it("reuses a valid cached access token", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({
      data: tokenResponse,
    });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await getAccessToken();

    vi.advanceTimersByTime(60_000);

    await expect(getAccessToken()).resolves.toBe(
      "access-token-1",
    );

    expect(post).toHaveBeenCalledTimes(1);
  });

  it("refreshes the access token before expiration", async () => {
    const post = vi.spyOn(axios, "post")
      .mockResolvedValueOnce({
        data: tokenResponse,
      })
      .mockResolvedValueOnce({
        data: refreshedTokenResponse,
      });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await getAccessToken();

    //Перемещаем время на одну минуту до истечения токена.
    vi.advanceTimersByTime(3_540_000);

    await expect(getAccessToken()).resolves.toBe(
      "access-token-2",
    );

    expect(post).toHaveBeenCalledTimes(2);

    const refreshBody = new URLSearchParams(
      String(post.mock.calls[1]![1]),
    );

    expect(refreshBody.get("grant_type")).toBe(
      "refresh_token",
    );

    expect(refreshBody.get("refresh_token")).toBe(
      "refresh-token-1",
    );

    expect(refreshBody.get("client_id")).toBe(
      options.clientId,
    );

    expect(refreshBody.get("client_secret")).toBe(
      options.clientSecret,
    );
  });

  it("uses the latest refresh token after rotation", async () => {
    const post = vi.spyOn(axios, "post")
      .mockResolvedValueOnce({
        data: tokenResponse,
      })
      .mockResolvedValueOnce({
        data: refreshedTokenResponse,
      })
      .mockResolvedValueOnce({
        data: {
          access_token: "access-token-3",
          refresh_token: "refresh-token-3",
          expires_in: 3600,
        },
      });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await getAccessToken();

    vi.advanceTimersByTime(3_540_000);

    await getAccessToken();

    vi.advanceTimersByTime(3_540_000);

    await expect(getAccessToken()).resolves.toBe(
      "access-token-3",
    );

    const refreshBody = new URLSearchParams(
      String(post.mock.calls[2]![1]),
    );

    expect(refreshBody.get("refresh_token")).toBe(
      "refresh-token-2",
    );

    expect(post).toHaveBeenCalledTimes(3);
  });

  it("shares one token request between concurrent callers", async () => {
    const post = vi.spyOn(axios, "post").mockResolvedValue({
      data: tokenResponse,
    });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    const results = await Promise.all(
      Array.from(
        { length: 10 },
        () => getAccessToken(),
      ),
    );

    expect(results).toEqual(
      Array(10).fill("access-token-1"),
    );

    expect(post).toHaveBeenCalledTimes(1);
  });

  it("shares one refresh request between concurrent callers", async () => {
    const post = vi.spyOn(axios, "post")
      .mockResolvedValueOnce({
        data: tokenResponse,
      })
      .mockResolvedValueOnce({
        data: refreshedTokenResponse,
      });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await getAccessToken();

    vi.advanceTimersByTime(3_540_000);

    const results = await Promise.all(
      Array.from(
        { length: 10 },
        () => getAccessToken(),
      ),
    );

    expect(results).toEqual(
      Array(10).fill("access-token-2"),
    );

    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each([
    { clientId: "", clientSecret: "secret" },
    { clientId: "client", clientSecret: "" },
  ])("rejects missing client credentials", async (credentials) => {
    const post = vi.spyOn(axios, "post");

    const getAccessToken =
      createSoundCloudTokenProvider(credentials);

    await expect(getAccessToken()).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );

    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    { ...tokenResponse, access_token: "" },
    { ...tokenResponse, refresh_token: "" },
    { ...tokenResponse, expires_in: 0 },
    { ...tokenResponse, expires_in: -1 },
    { ...tokenResponse, expires_in: NaN },
    { ...tokenResponse, expires_in: Infinity },
    null,
  ])("rejects an invalid token response", async (data) => {
    vi.spyOn(axios, "post").mockResolvedValue({
      data,
    });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await expect(getAccessToken()).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );
  });

  it("maps network errors to PlaybackUnavailableError", async () => {
    vi.spyOn(axios, "post").mockRejectedValue(
      new AxiosError("Network error", "ERR_NETWORK"),
    );

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await expect(getAccessToken()).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );
  });

  it("allows a new request after a failed token request", async () => {
    const post = vi.spyOn(axios, "post")
      .mockRejectedValueOnce(
        new AxiosError("Network error", "ERR_NETWORK"),
      )
      .mockResolvedValueOnce({
        data: tokenResponse,
      });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await expect(getAccessToken()).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );

    await expect(getAccessToken()).resolves.toBe(
      "access-token-1",
    );

    expect(post).toHaveBeenCalledTimes(2);
  });

  it("requests new credentials after an invalid refresh token", async () => {
    const invalidGrantError = Object.assign(
      new AxiosError("Invalid refresh token"),
      {
        response: {
          status: 400,
          data: {
            error: "invalid_grant",
          },
        },
      },
    );

    const post = vi.spyOn(axios, "post")
      .mockResolvedValueOnce({
        data: tokenResponse,
      })
      .mockRejectedValueOnce(invalidGrantError)
      .mockResolvedValueOnce({
        data: refreshedTokenResponse,
      });

    const getAccessToken =
      createSoundCloudTokenProvider(options);

    await getAccessToken();

    vi.advanceTimersByTime(3_540_000);

    await expect(getAccessToken()).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );

    await expect(getAccessToken()).resolves.toBe(
      "access-token-2",
    );

    expect(post).toHaveBeenCalledTimes(3);

    expect(post).toHaveBeenNthCalledWith(
      3,
      tokenUrl,
      "grant_type=client_credentials",
      expect.objectContaining({
        auth: {
          username: options.clientId,
          password: options.clientSecret,
        },
      }),
    );
  });
});