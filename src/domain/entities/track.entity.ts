/**
 * Доменная сущность музыкального трека LINER.
 * Представляет музыкальный трек независимо от источника
 * данных, внешних API и способа хранения.
 */

import type { Cover } from "../models/cover.js";
import type { TrackArtist } from "../models/track-artist.js";
import type { TrackAlbum } from "../models/track-album.js";

export interface Track {
  id: string;
  title: string;
  artists: TrackArtist[];
  album?: TrackAlbum;
  durationMs?: number;
  cover?: Cover;
  explicit?: boolean;
}