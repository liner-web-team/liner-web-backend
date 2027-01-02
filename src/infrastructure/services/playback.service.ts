import type { PlaybackService } from "../../application/interfaces/services/playback-service.interface.js";
import type { PlaybackProvider } from "../../application/interfaces/integrations/playback-provider.interface.js";

import {
  PlaybackNotFoundError,
  PlaybackUnsupportedError,
  PlaybackUnavailableError,
} from "../../application/errors/playback.error.js";

//Создаёт сервис выбора доступного источника воспроизведения.
export function createPlaybackService(
  playbackProviders: readonly PlaybackProvider[],
): PlaybackService {
  return {
    async resolve(input) {
      //Определяем поставщиков, поддерживающих идентификатор трека.
      const providers = playbackProviders.filter((provider) =>
        provider.supports(input.trackId),
      );

      if (providers.length === 0) {
        throw new PlaybackUnsupportedError(input.trackId);
      }

      let unavailable = false;

      //Проверяем поставщиков в порядке их регистрации.
      for (const provider of providers) {
        try {
          const playback = await provider.resolve(input);

          if (playback !== null) {
            return {
              trackId: input.trackId,
              playback,
            };
          }
        } catch (error: unknown) {
          if (error instanceof PlaybackUnavailableError) {
            unavailable = true;
            continue;
          }

          throw error;
        }
      }

      if (unavailable) {
        throw new PlaybackUnavailableError();
      }

      throw new PlaybackNotFoundError(input.trackId);
    },
  };
}