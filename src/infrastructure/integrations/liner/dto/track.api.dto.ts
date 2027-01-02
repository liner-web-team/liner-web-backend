/**
 * Контракты музыкальных треков внешнего Catalog API.
 * Учитывают особенности структуры данных микросервиса,
 * nullable-поля и дополнительные свойства.
 */

import type { Cover } from "../../../../domain/models/cover.js";
import type { TrackAlbum } from "../../../../domain/models/track-album.js";
import type { TrackDetails } from "../../../../application/dto/track.dto.js";

export interface ApiTrack {
  id: string;
  title: string;

  artists: {
    id: string | null;
    name: string;
  }[];

  durationMs?: number | null;
  album?: TrackAlbum | null;
  cover?: Cover | null;
  explicit?: boolean;

  audioVariant?: "music-video" | "premium-only";
  type?: "track";

  viewer?: {
    liked: boolean;
  };
}

export type ApiTrackDetails = TrackDetails;