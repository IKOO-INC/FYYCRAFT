import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const saves = pgTable("saves", {
  owner: text("owner").primaryKey(),
  data: jsonb("data").notNull(),
  backup: jsonb("backup"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  backupAt: timestamp("backup_at", { withTimezone: true }).notNull().defaultNow(),
});
