/**
 * Доменная модель контекста воспроизведения LINER.
 * Определяет источник, из которого пользователь
 * запустил музыкальный трек.
 */

// Известные источники воспроизведения.
export type PlaybackContextType =
  | "album"
  | "playlist"
  | "radio"
  | "search"
  | "library"
  | "explore"
  | "direct";

// Контекст воспроизведения и идентификатор источника.
export interface PlaybackContext {
  type: PlaybackContextType | string;
  id?: string;
}