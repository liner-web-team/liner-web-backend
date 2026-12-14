import { describe, expect, it } from "vitest";

import { createSoundCloudProvider } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud.provider.js";

//Проверяет поставщика воспроизведения SoundCloud.
describe("SoundCloudProvider", () => {
  const provider = createSoundCloudProvider();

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
});