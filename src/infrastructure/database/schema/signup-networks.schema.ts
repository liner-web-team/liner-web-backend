import { text, timestamp } from "drizzle-orm/pg-core";

import { accountSchema } from "./account.schema.js";

export const signupNetworks = accountSchema.table(
  "signup_networks",
  {
    networkHash: text("network_hash").primaryKey(),

    blockedUntil: timestamp("blocked_until", {
      withTimezone: true,
    }).notNull(),
  },
);