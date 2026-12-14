import type {
  PlaybackResolveInput,
  PlaybackResolveResponse,
} from "../../dto/playback.dto.js";

//Контракт сервиса определения источника воспроизведения.
export interface PlaybackService {
  resolve(input: PlaybackResolveInput): Promise<PlaybackResolveResponse>;
}