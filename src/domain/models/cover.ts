/**
 * Доменная модель изображения музыкального контента LINER.
 * Описывает обложки треков, альбомов,
 * исполнителей и плейлистов.
 */

export interface Cover {
  url: string;
  width: number;
  height: number;
  fallbackUrl?: string;
}