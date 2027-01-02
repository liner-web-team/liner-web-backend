/**
 * Доменная сущность музыкального альбома LINER.
 * Содержит основные сведения об альбоме
 * и связанных с ним исполнителях.
 */

import type { Cover } from "../models/cover.js";
import type { Artist } from "./artist.entity.js";

export interface Album {
  id: string;
  title: string;
  artists: Pick<Artist, "id" | "name">[];
  year?: number;
  cover?: Cover;
}