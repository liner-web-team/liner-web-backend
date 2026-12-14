//Модульные тесты определения аудиопотока SoundCloud.

import { describe, expect, it, vi } from "vitest";
import { AxiosError } from "axios";
import type { AxiosInstance } from "axios";

import { createSoundCloudStreamResolver } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud-stream.resolver.js";

import { PlaybackUnavailableError } from "../../../../../src/application/errors/playback.error.js";

import type { SoundCloudTrackApiDto } from "../../../../../src/infrastructure/integrations/playback/soundcloud/dto/soundcloud.api.dto.js";

//Тестовые данные композиции.
const trackId = "sc:2080701555";
const urn = "soundcloud:tracks:2080701555";

const trackPath = `/tracks/${encodeURIComponent(urn)}`;

const streamUrl =
  "https://audio.example.com/hls/playlist.m3u8";

const track: SoundCloudTrackApiDto = {
  urn,
  access: "playable",
  permalink_url: "https://soundcloud.com/test/track",
};

//Создаёт тестовый HTTP-клиент и Resolver.
function createTestResolver() {
  const get = vi.fn();

  const client = {
    get,
  } as unknown as AxiosInstance;

  return {
    get,
    resolve: createSoundCloudStreamResolver(client),
  };
}

//Создаёт тестовую HTTP-ошибку внешнего API.
function createHttpError(status: number) {
  return Object.assign(
    new AxiosError("SoundCloud API error"),
    {
      response: {
        status,
      },
    },
  );
}

describe("SoundCloudStreamResolver", () => {
  it("resolves a playable SoundCloud audio stream", async () => {
    const { get, resolve } = createTestResolver();

    get
      .mockResolvedValueOnce({
        data: track,
      })
      .mockResolvedValueOnce({
        data: {
          hls_aac_160_url: streamUrl,
        },
      });

    await expect(resolve(trackId)).resolves.toEqual({
      type: "audio",
      source: "soundcloud",
      protocol: "hls",
      url: streamUrl,
      mimeType: "application/vnd.apple.mpegurl",
    });

    expect(get).toHaveBeenCalledTimes(2);

    expect(get).toHaveBeenNthCalledWith(
      1,
      trackPath,
    );

    expect(get).toHaveBeenNthCalledWith(
      2,
      `${trackPath}/streams`,
    );
  });

  it.each([
    "B_HSa1dEL9s",
    "sc:invalid",
  ])("rejects unsupported track ID: %s", async (id) => {
    const { get, resolve } = createTestResolver();

    await expect(resolve(id)).resolves.toBeNull();

    expect(get).not.toHaveBeenCalled();
  });

  it("rejects a mismatched track URN", async () => {
    const { get, resolve } = createTestResolver();

    get.mockResolvedValueOnce({
      data: {
        ...track,
        urn: "soundcloud:tracks:123",
      },
    });

    await expect(resolve(trackId)).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );

    expect(get).toHaveBeenCalledTimes(1);
  });

  it.each(["preview", "blocked"] as const)(
    "does not resolve tracks with %s access",
    async (access) => {
      const { get, resolve } = createTestResolver();

      get.mockResolvedValueOnce({
        data: {
          ...track,
          access,
        },
      });

      await expect(resolve(trackId)).resolves.toBeNull();

      expect(get).toHaveBeenCalledTimes(1);
    },
  );

  it("returns null when no audio streams are available", async () => {
    const { get, resolve } = createTestResolver();

    get
      .mockResolvedValueOnce({
        data: track,
      })
      .mockResolvedValueOnce({
        data: {},
      });

    await expect(resolve(trackId)).resolves.toBeNull();

    expect(get).toHaveBeenCalledTimes(2);
  });

  it("returns null when the track is not found", async () => {
    const { get, resolve } = createTestResolver();

    get.mockRejectedValueOnce(createHttpError(404));

    await expect(resolve(trackId)).resolves.toBeNull();

    expect(get).toHaveBeenCalledTimes(1);
  });

  it("returns null when streams are not found", async () => {
    const { get, resolve } = createTestResolver();

    get
      .mockResolvedValueOnce({
        data: track,
      })
      .mockRejectedValueOnce(createHttpError(404));

    await expect(resolve(trackId)).resolves.toBeNull();

    expect(get).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403, 429, 503])(
    "maps HTTP %s to PlaybackUnavailableError",
    async (status) => {
      const { get, resolve } = createTestResolver();

      get.mockRejectedValueOnce(createHttpError(status));

      await expect(resolve(trackId)).rejects.toBeInstanceOf(
        PlaybackUnavailableError,
      );
    },
  );

  it("handles network errors", async () => {
    const { get, resolve } = createTestResolver();

    get.mockRejectedValueOnce(
      new AxiosError("Network error", "ERR_NETWORK"),
    );

    await expect(resolve(trackId)).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );
  });

  it("propagates unexpected errors", async () => {
    const { get, resolve } = createTestResolver();

    const error = new Error("Unexpected error");

    get.mockRejectedValueOnce(error);

    await expect(resolve(trackId)).rejects.toBe(error);
  });
});