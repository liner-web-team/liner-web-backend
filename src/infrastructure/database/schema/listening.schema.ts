// Defines the existing PostgreSQL schema for listening-related tables.

import { pgSchema } from "drizzle-orm/pg-core";

export const listeningSchema = pgSchema("listening");