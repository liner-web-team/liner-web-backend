//Преобразование данных SoundCloud API в прикладные модели Playback.

import type { AudioPlayback } from "../../../../application/dto/playback.dto.js";

import type {
  SoundCloudTrackApiDto,
  SoundCloudStreamsApiDto,
} from "./dto/soundcloud.api.dto.js";

//Проверяет корректность HTTPS-ссылки на аудиопоток.
function isValidStreamUrl(
  value: string | undefined,
): value is string {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

//Преобразует доступный аудиопоток SoundCloud.
export function mapSoundCloudPlayback(
  track: SoundCloudTrackApiDto,
  streams: SoundCloudStreamsApiDto,
): AudioPlayback | null {
  //Не используем демонстрационные и заблокированные треки.
  if (track.access !== "playable") {
    return null;
  }

  //Выбираем доступный поток с наилучшим качеством.
  const url = [
    streams.hls_aac_160_url,
    streams.hls_aac_96_url,
  ].find(isValidStreamUrl);

  if (!url) {
    return null;
  }

  return {
    type: "audio",
    source: "soundcloud",
    protocol: "hls",
    url,
    mimeType: "application/vnd.apple.mpegurl",
  };
}