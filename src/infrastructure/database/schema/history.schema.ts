// Maps the existing listening.history PostgreSQL table.

import {
  boolean,
  integer,
  jsonb,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { listeningSchema } from "./listening.schema.js";
import { users } from "./users.schema.js";

export const history = listeningSchema.table("history", {
  id: uuid("id").defaultRandom().primaryKey(),

  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),

  trackId: text("track_id").notNull(),

  trackSnapshot: jsonb("track_snapshot").notNull(),

  playedDurationMs: integer("played_duration_ms").notNull(),

  trackDurationMs: integer("track_duration_ms"),

  contextType: text("context_type"),

  contextId: text("context_id"),

  completed: boolean("completed").default(false).notNull(),

  skipped: boolean("skipped").default(false).notNull(),

  createdAt: timestamp("created_at", {
    withTimezone: true,
  })
    .defaultNow()
    .notNull(),

  playbackSessionId: text("playback_session_id").notNull(),

  listeningSessionId: text("listening_session_id").notNull(),

  completionRate: real("completion_rate").notNull(),

  loopCount: integer("loop_count").default(0).notNull(),

  hasSeekBackward: boolean("has_seek_backward")
    .default(false)
    .notNull(),
});