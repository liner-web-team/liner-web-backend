/**
 * Контракты HTTP-запросов Lyrics Web API.
 * Описывают ID трека и дополнительные метаданные для поиска текста.
 */

export interface LyricsResolveParams {
  id: string;
}

export interface LyricsResolveQuery {
  title?: string;
  artist?: string;
  durationMs?: number;
}

/**
 * Контракты ответа Lyrics Service.
 * Описывают текст песни, формат и уровень синхронизации.
 */

export type LyricsFormat = "plain" | "lrc" | "ttml" | "qrc" | "richsync";
//показывает, насколько точно текст песни синхронизирован с воспроизводимой музыкой.
export type LyricsSyncLevel = "plain" | "line_level" | "word_level" | "syllable_level";

export type LyricsContentKind = "plain" | "line_synced" | "word_synced" | "syllable_synced";

export interface LyricsContent {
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

export interface LyricsResolveResponse {
  trackId: string;
  cached: boolean;
  lyrics: LyricsContent;
}
