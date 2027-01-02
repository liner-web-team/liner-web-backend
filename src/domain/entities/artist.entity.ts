/**
 * Доменная сущность музыкального исполнителя LINER.
 * Представляет исполнителя независимо от источника
 * данных и внешних API.
 */

import type { Cover } from "../models/cover.js";

export interface Artist {
  id: string;
  name: string;
  cover?: Cover;
}