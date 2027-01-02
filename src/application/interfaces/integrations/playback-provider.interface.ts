import type { PlaybackSource } from "../../../domain/models/playback-source.js";

import type {
  AudioPlayback,
  EmbedPlayback,
  PlaybackResolveInput,
} from "../../dto/playback.dto.js";

//Общий контракт поставщика источника воспроизведения.
export interface PlaybackProvider {
  readonly source: PlaybackSource;

  supports(trackId: string): boolean;

  resolve(
    input: PlaybackResolveInput,
  ): Promise<AudioPlayback | EmbedPlayback | null>;
}