import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  deviceId: text("device_id").notNull().unique(),
  plan: text("plan").notNull().default("free"),
  planExpiresAt: text("plan_expires_at"),
  defaultGrader: text("default_grader").notNull().default("PSA"),
  defaultGraderSet: integer("default_grader_set", { mode: "boolean" }).notNull().default(false),
  createdAt: text("created_at").notNull(),
});

export const scans = sqliteTable("scans", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  cardId: text("card_id").notNull(),
  grader: text("grader").notNull().default("PSA"),
  graderDefaulted: integer("grader_defaulted", { mode: "boolean" }).notNull().default(false),
  graderSource: text("grader_source").notNull().default("request"),
  frontPath: text("front_path").notNull(),
  backPath: text("back_path"),
  estimateJson: text("estimate_json").notNull(),
  modelVersion: text("model_version").notNull(),
  costUsd: real("cost_usd").notNull(),
  verdictJson: text("verdict_json").notNull(),
  sharePath: text("share_path"),
  createdAt: text("created_at").notNull(),
});

export const receipts = sqliteTable("receipts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  provider: text("provider").notNull(),
  plan: text("plan").notNull(),
  mock: integer("mock", { mode: "boolean" }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  rawJson: text("raw_json").notNull(),
  createdAt: text("created_at").notNull(),
});

/**
 * Preview source of truth. Column names match ops/metrics-and-support.md:
 * events(event_name, user_id, scan_id, ts, props jsonb)
 */
export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  eventName: text("event_name").notNull(),
  userId: text("user_id").notNull(),
  scanId: text("scan_id"),
  ts: text("ts").notNull(),
  props: text("props").notNull().default("{}"),
});

export const feedback = sqliteTable("feedback", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  scanId: text("scan_id"),
  category: text("category"),
  message: text("message").notNull(),
  appVersion: text("app_version").notNull(),
  platform: text("platform").notNull(),
  createdAt: text("created_at").notNull(),
});
