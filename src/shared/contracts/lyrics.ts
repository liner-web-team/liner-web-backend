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