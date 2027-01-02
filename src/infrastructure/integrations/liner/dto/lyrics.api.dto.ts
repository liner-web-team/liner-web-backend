/**
 * Контракты внешнего Lyrics API.
 * Описывают структуру данных, получаемых
 * от микросервиса текстов песен LINER.
 */

import type {
  LyricsFormat,
  LyricsSyncLevel,
  LyricsContentKind,
} from "../../../../domain/models/lyrics-content.js";

export interface ApiLyricsContent {
  format: LyricsFormat;
  content: string;
  syncLevel: LyricsSyncLevel;
  contentKind: LyricsContentKind;

  explicit?: boolean;

  matchedTrack?: {
    title?: string;
    artists?: string[];
    durationMs?: number;
  };
}

export interface ApiLyricsResolveResponse {
  trackId: string;
  cached: boolean;
  lyrics: ApiLyricsContent;
}