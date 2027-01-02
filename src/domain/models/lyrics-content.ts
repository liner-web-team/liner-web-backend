/**
 * Доменная модель содержимого текста песни LINER.
 * Описывает формат текста, уровень синхронизации
 * и характеристики музыкального контента.
 */

export type LyricsFormat =
  | "plain"
  | "lrc"
  | "ttml"
  | "qrc"
  | "richsync";

export type LyricsSyncLevel =
  | "plain"
  | "line_level"
  | "word_level"
  | "syllable_level";

export type LyricsContentKind =
  | "plain"
  | "line_synced"
  | "word_synced"
  | "syllable_synced";

export interface LyricsContent {
  format: LyricsFormat;
  content: string;
  syncLevel: LyricsSyncLevel;
  contentKind: LyricsContentKind;

  explicit?: boolean;
}