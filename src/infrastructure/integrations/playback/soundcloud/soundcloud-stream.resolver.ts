//Определяет доступный аудиопоток через официальный SoundCloud API.

import { isAxiosError } from "axios";
import type { AxiosInstance } from "axios";

import type { AudioPlayback } from "../../../../application/dto/playback.dto.js";

import { PlaybackUnavailableError } from "../../../../application/errors/playback.error.js";

import type {
  SoundCloudTrackApiDto,
  SoundCloudStreamsApiDto,
} from "./dto/soundcloud.api.dto.js";

import { mapSoundCloudPlayback } from "./soundcloud.mapper.js";

//Проверяет формат идентификатора SoundCloud.
const SOUNDCLOUD_TRACK_ID_PATTERN = /^sc:[1-9][0-9]{0,19}$/;

//Создаёт механизм определения аудиопотока SoundCloud.
export function createSoundCloudStreamResolver(
  soundCloudClient: AxiosInstance,
) {
  return async function resolve(
    trackId: string,
  ): Promise<AudioPlayback | null> {
    if (!SOUNDCLOUD_TRACK_ID_PATTERN.test(trackId)) {
      return null;
    }

    //Преобразуем идентификатор LINER в URN SoundCloud.
    const urn = `soundcloud:tracks:${trackId.slice(3)}`;

    const trackPath = `/tracks/${encodeURIComponent(urn)}`;

    try {
      //Получаем информацию о композиции.
      const trackResponse =
        await soundCloudClient.get<SoundCloudTrackApiDto>(
          trackPath,
        );

      const track = trackResponse.data;

      //Проверяем соответствие полученного идентификатора.
      if (!track || track.urn !== urn) {
        throw new PlaybackUnavailableError();
      }

      //Проверяем доступность полноценного воспроизведения.
      if (track.access !== "playable") {
        return null;
      }

      //Получаем доступные форматы аудиопотока.
      const streamsResponse =
        await soundCloudClient.get<SoundCloudStreamsApiDto>(
          `${trackPath}/streams`,
        );

      //Преобразуем внешний ответ в прикладную модель.
      return mapSoundCloudPlayback(
        track,
        streamsResponse.data,
      );
    } catch (error: unknown) {
      if (isAxiosError(error)) {
        if (error.response?.status === 404) {
          return null;
        }

        //Не передаём наружу технические данные внешнего API.
        throw new PlaybackUnavailableError();
      }

      throw error;
    }
  };
}