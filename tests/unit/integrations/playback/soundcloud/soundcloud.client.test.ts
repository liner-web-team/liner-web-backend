//Модульные тесты HTTP-клиента SoundCloud.

import { describe, expect, it, vi } from "vitest";
import type { InternalAxiosRequestConfig } from "axios";

import { createSoundCloudClient } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud.client.js";

//Создаёт тестовый HTTP-адаптер без сетевых запросов.
function createMockAdapter() {
  return vi.fn(async (config: InternalAxiosRequestConfig) => ({
    data: { success: true },
    status: 200,
    statusText: "OK",
    headers: {},
    config,
  }));
}

describe("SoundCloudClient", () => {
  it("creates a client with correct configuration", () => {
    const getAccessToken = vi.fn().mockResolvedValue("test-token");

    const client = createSoundCloudClient(getAccessToken);

    expect(client.defaults.baseURL).toBe(
      "https://api.soundcloud.com",
    );

    expect(client.defaults.timeout).toBe(10_000);
    expect(client.defaults.maxRedirects).toBe(0);
  });

  it("adds OAuth authorization to requests", async () => {
    const getAccessToken = vi.fn().mockResolvedValue("test-token");
    const client = createSoundCloudClient(getAccessToken);

    const adapter = createMockAdapter();
    client.defaults.adapter = adapter;

    await client.get("/tracks/2080701555");

    expect(getAccessToken).toHaveBeenCalledTimes(1);

    const config = adapter.mock.calls[0]![0];

    expect(config.headers.get("Authorization")).toBe(
      "OAuth test-token",
    );
  });

  it("obtains a current access token for every request", async () => {
    const getAccessToken = vi.fn()
      .mockResolvedValueOnce("first-token")
      .mockResolvedValueOnce("second-token");

    const client = createSoundCloudClient(getAccessToken);

    const adapter = createMockAdapter();
    client.defaults.adapter = adapter;

    await client.get("/tracks/2080701555");
    await client.get("/tracks/2080701555");

    expect(getAccessToken).toHaveBeenCalledTimes(2);

    expect(
      adapter.mock.calls[0]![0].headers.get("Authorization"),
    ).toBe("OAuth first-token");

    expect(
      adapter.mock.calls[1]![0].headers.get("Authorization"),
    ).toBe("OAuth second-token");
  });

  it("rejects an empty access token", async () => {
    const getAccessToken = vi.fn().mockResolvedValue(" ");

    const client = createSoundCloudClient(getAccessToken);

    const adapter = createMockAdapter();
    client.defaults.adapter = adapter;

    await expect(
      client.get("/tracks/2080701555"),
    ).rejects.toThrow("SoundCloud access token is required");

    expect(adapter).not.toHaveBeenCalled();
  });

  it("rejects requests to external origins", async () => {
    const getAccessToken = vi.fn().mockResolvedValue("test-token");

    const client = createSoundCloudClient(getAccessToken);

    const adapter = createMockAdapter();
    client.defaults.adapter = adapter;

    await expect(
      client.get("https://example.com/tracks/2080701555"),
    ).rejects.toThrow("Invalid SoundCloud API origin");

    expect(getAccessToken).not.toHaveBeenCalled();
    expect(adapter).not.toHaveBeenCalled();
  });

  it("propagates access token provider errors", async () => {
    const error = new Error("Token provider unavailable");

    const getAccessToken = vi.fn().mockRejectedValue(error);

    const client = createSoundCloudClient(getAccessToken);

    const adapter = createMockAdapter();
    client.defaults.adapter = adapter;

    await expect(
      client.get("/tracks/2080701555"),
    ).rejects.toBe(error);

    expect(adapter).not.toHaveBeenCalled();
  });
});