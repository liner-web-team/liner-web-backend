
import type { Cover } from "./cover.js";

export interface TrackArtist {
  id?: string;
  name: string;
}

export interface TrackAlbum {
  id: string;
  title: string;
}

export interface Track {
  id: string;
  title: string;
  artists: TrackArtist[];
  album?: TrackAlbum;
  durationMs?: number;
  cover?: Cover;
  explicit?: boolean;
}


//Контракт трека, получаемого от Catalog API. Учитывает nullable и необязательные поля микросервиса.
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


export interface TrackDetails extends Track {
  description?: string;
  releaseDate?: string;
  viewer?: {
    liked: boolean;
  };
  relatedTracks?: Track[];
}

export type ApiTrackDetails = TrackDetails;
