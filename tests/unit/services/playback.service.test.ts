import { describe, expect, it, vi } from "vitest";

import { createPlaybackService } from "../../../src/infrastructure/services/playback.service.js";

import type { PlaybackProvider } from "../../../src/application/interfaces/integrations/playback-provider.interface.js";

import {
  PlaybackNotFoundError,
  PlaybackUnsupportedError,
  PlaybackUnavailableError,
} from "../../../src/application/errors/playback.error.js";

//Тестовые входные данные воспроизведения.
const input = {
  trackId: "sc:2080701555",
  userId: "test-user",
};

//Тестовые данные доступного источника воспроизведения.
const playback = {
  type: "embed",
  source: "soundcloud",
  url: "https://w.soundcloud.com/player/",
} as const;

//Создаёт тестового поставщика воспроизведения.
function createProvider(
  overrides: Partial<PlaybackProvider> = {},
): PlaybackProvider {
  return {
    source: "soundcloud",
    supports: vi.fn().mockReturnValue(true),
    resolve: vi.fn().mockResolvedValue(playback),
    ...overrides,
  };
}

//Проверяет работу сервиса выбора источника воспроизведения.
describe("PlaybackService", () => {
  it("resolves playback from a supported provider", async () => {
    const provider = createProvider();
    const service = createPlaybackService([provider]);

    await expect(service.resolve(input)).resolves.toEqual({
      trackId: input.trackId,
      playback,
    });

    expect(provider.supports).toHaveBeenCalledWith(input.trackId);
    expect(provider.resolve).toHaveBeenCalledWith(input);
  });

  it("throws when no providers are registered", async () => {
    const service = createPlaybackService([]);

    await expect(service.resolve(input)).rejects.toBeInstanceOf(
      PlaybackUnsupportedError,
    );
  });

  it("skips unsupported providers", async () => {
    const unsupported = createProvider({
      supports: vi.fn().mockReturnValue(false),
    });

    const supported = createProvider();

    const service = createPlaybackService([
      unsupported,
      supported,
    ]);

    await expect(service.resolve(input)).resolves.toEqual({
      trackId: input.trackId,
      playback,
    });

    expect(unsupported.resolve).not.toHaveBeenCalled();
    expect(supported.resolve).toHaveBeenCalledWith(input);
  });

  it("throws when all providers are unsupported", async () => {
    const provider = createProvider({
      supports: vi.fn().mockReturnValue(false),
    });

    const service = createPlaybackService([provider]);

    await expect(service.resolve(input)).rejects.toBeInstanceOf(
      PlaybackUnsupportedError,
    );

    expect(provider.resolve).not.toHaveBeenCalled();
  });

  it("tries the next provider when playback is not found", async () => {
    const first = createProvider({
      resolve: vi.fn().mockResolvedValue(null),
    });

    const second = createProvider();

    const service = createPlaybackService([first, second]);

    await expect(service.resolve(input)).resolves.toEqual({
      trackId: input.trackId,
      playback,
    });

    expect(first.resolve).toHaveBeenCalledWith(input);
    expect(second.resolve).toHaveBeenCalledWith(input);
  });

  it("throws when playback is not found", async () => {
    const provider = createProvider({
      resolve: vi.fn().mockResolvedValue(null),
    });

    const service = createPlaybackService([provider]);

    await expect(service.resolve(input)).rejects.toBeInstanceOf(
      PlaybackNotFoundError,
    );
  });

  it("tries the next provider when the first is unavailable", async () => {
    const first = createProvider({
      resolve: vi.fn().mockRejectedValue(
        new PlaybackUnavailableError(),
      ),
    });

    const second = createProvider();

    const service = createPlaybackService([first, second]);

    await expect(service.resolve(input)).resolves.toEqual({
      trackId: input.trackId,
      playback,
    });

    expect(second.resolve).toHaveBeenCalledWith(input);
  });

  it("throws when playback providers are unavailable", async () => {
    const provider = createProvider({
      resolve: vi.fn().mockRejectedValue(
        new PlaybackUnavailableError(),
      ),
    });

    const service = createPlaybackService([provider]);

    await expect(service.resolve(input)).rejects.toBeInstanceOf(
      PlaybackUnavailableError,
    );
  });

  it("propagates unexpected errors", async () => {
    const error = new Error("Unexpected provider error");

    const provider = createProvider({
      resolve: vi.fn().mockRejectedValue(error),
    });

    const service = createPlaybackService([provider]);

    await expect(service.resolve(input)).rejects.toBe(error);
  });

  it("stops resolving after the first successful provider", async () => {
    const first = createProvider();
    const second = createProvider();

    const service = createPlaybackService([first, second]);

    await service.resolve(input);

    expect(first.resolve).toHaveBeenCalledWith(input);
    expect(second.resolve).not.toHaveBeenCalled();
  });
});