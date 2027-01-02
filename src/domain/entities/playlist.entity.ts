/**
 * Доменная сущность музыкального плейлиста LINER.
 * Содержит основные свойства плейлиста независимо
 * от его происхождения и способа хранения.
 */

export interface Playlist {
  id: string;
  title: string;
  description?: string;
}