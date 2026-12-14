//Модульные тесты поставщика воспроизведения SoundCloud.

import { describe, expect, it, vi } from "vitest";

import { createSoundCloudProvider } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud.provider.js";

import type { AudioPlayback } from "../../../../../src/application/dto/playback.dto.js";

import { PlaybackUnavailableError } from "../../../../../src/application/errors/playback.error.js";

describe("SoundCloudProvider", () => {
  const provider = createSoundCloudProvider();

  //Тестовые данные прямого аудиопотока.
  const audioPlayback: AudioPlayback = {
    type: "audio",
    source: "soundcloud",
    protocol: "hls",
    url: "https://audio.example.com/playlist.m3u8",
    mimeType: "application/vnd.apple.mpegurl",
  };

  it("identifies SoundCloud as the playback source", () => {
    expect(provider.source).toBe("soundcloud");
  });

  it("supports a valid SoundCloud track ID", () => {
    expect(provider.supports("sc:2080701555")).toBe(true);
  });

  it("does not support a YouTube track ID", () => {
    expect(provider.supports("B_HSa1dEL9s")).toBe(false);
  });

  it.each([
    "",
    "sc:",
    "sc:abc",
    "sc:0",
    "sc:-123",
    "sc:0123",
    "sc:123.45",
    "sc:123456789012345678901",
  ])("rejects invalid track ID: %s", (trackId) => {
    expect(provider.supports(trackId)).toBe(false);
  });

  it("resolves a SoundCloud embed playback URL", async () => {
    const result = await provider.resolve({
      trackId: "sc:2080701555",
      userId: "test-user",
    });

    expect(result).toEqual({
      type: "embed",
      source: "soundcloud",
      url: expect.any(String),
    });

    const url = new URL(result!.url);

    expect(url.origin).toBe("https://w.soundcloud.com");
    expect(url.pathname).toBe("/player/");

    expect(url.searchParams.get("url")).toBe(
      "https://api.soundcloud.com/tracks/2080701555",
    );

    expect(url.searchParams.get("auto_play")).toBe("false");
  });

  it("returns null for an unsupported track ID", async () => {
    const result = await provider.resolve({
      trackId: "B_HSa1dEL9s",
      userId: "test-user",
    });

    expect(result).toBeNull();
  });

  //Проверяет получение прямого аудиопотока через Resolver.
  it("resolves direct audio through the stream resolver", async () => {
    const resolveStream = vi.fn().mockResolvedValue(
      audioPlayback,
    );

    const directProvider =
      createSoundCloudProvider(resolveStream);

    const result = await directProvider.resolve({
      trackId: "sc:2080701555",
      userId: "test-user",
    });

    expect(result).toEqual(audioPlayback);

    expect(resolveStream).toHaveBeenCalledTimes(1);

    expect(resolveStream).toHaveBeenCalledWith(
      "sc:2080701555",
    );
  });

  //Проверяет отсутствие автоматического перехода на Widget.
  it("returns null when the direct stream is unavailable", async () => {
    const resolveStream = vi.fn().mockResolvedValue(null);

    const directProvider =
      createSoundCloudProvider(resolveStream);

    const result = await directProvider.resolve({
      trackId: "sc:2080701555",
      userId: "test-user",
    });

    expect(result).toBeNull();
    expect(resolveStream).toHaveBeenCalledTimes(1);
  });

  //Проверяет передачу ошибок Resolver вышестоящему сервису.
  it("propagates stream resolver errors", async () => {
    const error = new PlaybackUnavailableError();

    const resolveStream = vi.fn().mockRejectedValue(error);

    const directProvider =
      createSoundCloudProvider(resolveStream);

    await expect(
      directProvider.resolve({
        trackId: "sc:2080701555",
        userId: "test-user",
      }),
    ).rejects.toBe(error);
  });

  //Проверяет отсутствие вызова Resolver для неподдерживаемого ID.
  it("does not call the resolver for unsupported tracks", async () => {
    const resolveStream = vi.fn();

    const directProvider =
      createSoundCloudProvider(resolveStream);

    const result = await directProvider.resolve({
      trackId: "B_HSa1dEL9s",
      userId: "test-user",
    });

    expect(result).toBeNull();
    expect(resolveStream).not.toHaveBeenCalled();
  });
});