import type { PlaybackSource } from "../../domain/models/playback-source.js";

//Входные данные для определения источника воспроизведения.
export interface PlaybackResolveInput {
  trackId: string;
  userId: string;
}

//Данные для прямого воспроизведения аудиопотока.
export interface AudioPlayback {
  type: "audio";
  source: PlaybackSource;
  url: string;
  protocol: "progressive" | "hls";
  mimeType?: string;
  expiresAt?: string;
}

//Данные для воспроизведения через встроенный плеер.
export interface EmbedPlayback {
  type: "embed";
  source: "soundcloud" | "youtube";
  url: string;
}

//Результат определения источника воспроизведения.
export interface PlaybackResolveResponse {
  trackId: string;
  playback: AudioPlayback | EmbedPlayback;
}