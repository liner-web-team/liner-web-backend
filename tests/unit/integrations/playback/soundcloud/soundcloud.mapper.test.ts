//Модульные тесты преобразования аудиопотоков SoundCloud.

import { describe, expect, it } from "vitest";

import { mapSoundCloudPlayback } from "../../../../../src/infrastructure/integrations/playback/soundcloud/soundcloud.mapper.js";

import type {
  SoundCloudTrackApiDto,
} from "../../../../../src/infrastructure/integrations/playback/soundcloud/dto/soundcloud.api.dto.js";

//Тестовые данные доступной композиции.
const track: SoundCloudTrackApiDto = {
  urn: "soundcloud:tracks:2080701555",
  access: "playable",
  permalink_url: "https://soundcloud.com/test/track",
};

//Тестовые ссылки на аудиопотоки разного качества.
const highQualityUrl =
  "https://audio.example.com/hls/160/playlist.m3u8";

const lowQualityUrl =
  "https://audio.example.com/hls/96/playlist.m3u8";

describe("SoundCloudMapper", () => {
  it("maps a playable track to AudioPlayback", () => {
    const result = mapSoundCloudPlayback(track, {
      hls_aac_160_url: highQualityUrl,
    });

    expect(result).toEqual({
      type: "audio",
      source: "soundcloud",
      protocol: "hls",
      url: highQualityUrl,
      mimeType: "application/vnd.apple.mpegurl",
    });
  });

  it("prefers the highest available audio quality", () => {
    const result = mapSoundCloudPlayback(track, {
      hls_aac_160_url: highQualityUrl,
      hls_aac_96_url: lowQualityUrl,
    });

    expect(result?.url).toBe(highQualityUrl);
  });

  it("falls back to lower audio quality", () => {
    const result = mapSoundCloudPlayback(track, {
      hls_aac_96_url: lowQualityUrl,
    });

    expect(result?.url).toBe(lowQualityUrl);
  });

  it("falls back when the high quality URL is invalid", () => {
    const result = mapSoundCloudPlayback(track, {
      hls_aac_160_url: "invalid-url",
      hls_aac_96_url: lowQualityUrl,
    });

    expect(result?.url).toBe(lowQualityUrl);
  });

  it.each(["preview", "blocked"] as const)(
    "rejects tracks with %s access",
    (access) => {
      const result = mapSoundCloudPlayback(
        { ...track, access },
        { hls_aac_160_url: highQualityUrl },
      );

      expect(result).toBeNull();
    },
  );

  it("returns null when no streams are available", () => {
    const result = mapSoundCloudPlayback(track, {});

    expect(result).toBeNull();
  });

  it("does not use preview streams as full audio", () => {
    const result = mapSoundCloudPlayback(track, {
      preview_mp3_128_url:
        "https://audio.example.com/preview.mp3",
    });

    expect(result).toBeNull();
  });

  it.each([
    "",
    "invalid-url",
    "http://audio.example.com/playlist.m3u8",
    "ftp://audio.example.com/playlist.m3u8",
    "javascript:alert(1)",
    "https://user:password@audio.example.com/playlist.m3u8",
  ])("rejects invalid or unsafe stream URL: %s", (url) => {
    const result = mapSoundCloudPlayback(track, {
      hls_aac_160_url: url,
    });

    expect(result).toBeNull();
  });

  it("preserves signed stream URL parameters", () => {
    const signedUrl =
      `${highQualityUrl}?signature=test&expires=1234567890`;

    const result = mapSoundCloudPlayback(track, {
      hls_aac_160_url: signedUrl,
    });

    expect(result?.url).toBe(signedUrl);
  });
});