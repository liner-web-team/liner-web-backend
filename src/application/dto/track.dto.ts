/**
 * Прикладные модели расширенной информации
 * о музыкальных треках LINER.
 */

import type { Track } from "../../domain/entities/track.entity.js";

export interface TrackDetails extends Track {
  description?: string;
  releaseDate?: string;
  viewer?: {
    liked: boolean;
  };
  relatedTracks?: Track[];
}