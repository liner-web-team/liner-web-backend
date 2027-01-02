import type { PlaybackProvider } from "../../../../application/interfaces/integrations/playback-provider.interface.js";

//Проверяет формат идентификатора композиции SoundCloud.
const SOUNDCLOUD_TRACK_ID_PATTERN = /^sc:[1-9][0-9]{0,19}$/;

//Создаёт поставщика воспроизведения SoundCloud.
export function createSoundCloudProvider(): PlaybackProvider {
  return {
    source: "soundcloud",

    supports(trackId) {
      return SOUNDCLOUD_TRACK_ID_PATTERN.test(trackId);
    },

    async resolve(input) {
      if (!SOUNDCLOUD_TRACK_ID_PATTERN.test(input.trackId)) {
        return null;
      }

      const trackId = input.trackId.slice(3);

      const url = new URL("https://w.soundcloud.com/player/");

      url.searchParams.set(
        "url",
        `https://api.soundcloud.com/tracks/${trackId}`,
      );

      url.searchParams.set("auto_play", "false");

      return {
        type: "embed",
        source: "soundcloud",
        url: url.toString(),
      };
    },
  };
}