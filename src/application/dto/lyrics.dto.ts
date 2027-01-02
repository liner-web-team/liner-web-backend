/**
 * Прикладные контракты получения текстов песен LINER.
 * Описывают параметры поиска, результат сопоставления
 * и результат получения текста песни.
 */

import type { LyricsContent } from "../../domain/models/lyrics-content.js";

export interface LyricsResolveQuery {
  title?: string;
  artist?: string;
  durationMs?: number;
}

export interface ResolvedLyricsContent extends LyricsContent {
  matchedTrack?: {
    title?: string;
    artists?: string[];
    durationMs?: number;
  };
}

export interface LyricsResolveResponse {
  trackId: string;
  cached: boolean;
  lyrics: ResolvedLyricsContent;
}