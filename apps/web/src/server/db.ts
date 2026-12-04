import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";
import { createDefaultScanStore, createNoopScanStore, type ScanStore } from "./scan-store";

export type AppDb = BetterSQLite3Database<typeof schema>;

const DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'free',
  plan_expires_at TEXT,
  default_grader TEXT NOT NULL DEFAULT 'PSA',
  default_grader_set INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  grader TEXT NOT NULL DEFAULT 'PSA',
  grader_defaulted INTEGER NOT NULL DEFAULT 0,
  grader_source TEXT NOT NULL DEFAULT 'request',
  front_path TEXT NOT NULL,
  back_path TEXT,
  estimate_json TEXT NOT NULL,
  model_version TEXT NOT NULL,
  cost_usd REAL NOT NULL,
  verdict_json TEXT NOT NULL,
  share_path TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  plan TEXT NOT NULL,
  mock INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  raw_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_name TEXT NOT NULL,
  user_id TEXT NOT NULL,
  scan_id TEXT,
  ts TEXT NOT NULL,
  props TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS events_user_ts ON events (user_id, ts);
CREATE INDEX IF NOT EXISTS events_scan ON events (scan_id);
CREATE INDEX IF NOT EXISTS events_name_ts ON events (event_name, ts);
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  scan_id TEXT,
  category TEXT,
  message TEXT NOT NULL,
  app_version TEXT NOT NULL,
  platform TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS feedback_user_created ON feedback (user_id, created_at);
`;

export type DbHandles = {
  db: AppDb;
  sqlite: Database.Database;
  dataDir: string;
  uploadDir: string;
  scanStore: ScanStore;
};

export function openDb(databasePath: string, options?: { scanStore?: ScanStore }): DbHandles {
  const memory = databasePath === ":memory:";
  const resolved = memory ? ":memory:" : path.resolve(databasePath);
  const dataDir = memory ? getDataDir() : path.dirname(resolved);
  fs.mkdirSync(dataDir, { recursive: true });
  const uploadDir = path.join(dataDir, "uploads");
  fs.mkdirSync(uploadDir, { recursive: true });
  const sqlite = new Database(resolved);
  if (!memory) sqlite.pragma("journal_mode = WAL");
  sqlite.exec(DDL);
  migrateColumns(sqlite);
  const db = drizzle(sqlite, { schema });
  return {
    db,
    sqlite,
    dataDir,
    uploadDir,
    scanStore: options?.scanStore ?? createNoopScanStore(),
  };
}

function hasColumn(sqlite: Database.Database, table: string, column: string): boolean {
  const cols = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((row) => row.name === column);
}

/** Existing preview DBs created before multi-grader columns. */
function migrateColumns(sqlite: Database.Database): void {
  if (!hasColumn(sqlite, "users", "default_grader")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN default_grader TEXT NOT NULL DEFAULT 'PSA'`);
  }
  if (!hasColumn(sqlite, "scans", "grader")) {
    sqlite.exec(`ALTER TABLE scans ADD COLUMN grader TEXT NOT NULL DEFAULT 'PSA'`);
  }
  if (!hasColumn(sqlite, "users", "default_grader_set")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN default_grader_set INTEGER NOT NULL DEFAULT 0`);
    sqlite.exec(`UPDATE users SET default_grader_set = 1 WHERE default_grader != 'PSA'`);
  }
  if (!hasColumn(sqlite, "scans", "grader_defaulted")) {
    sqlite.exec(`ALTER TABLE scans ADD COLUMN grader_defaulted INTEGER NOT NULL DEFAULT 0`);
  }
  if (!hasColumn(sqlite, "scans", "grader_source")) {
    sqlite.exec(`ALTER TABLE scans ADD COLUMN grader_source TEXT NOT NULL DEFAULT 'request'`);
  }
}

let defaultHandles: DbHandles | null = null;

export function getDataDir(): string {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (process.env.VERCEL && !process.env.DATABASE_PATH) {
    return "/tmp/tencheck";
  }
  return path.join(process.cwd(), ".data");
}

export function getDatabasePath(): string {
  return process.env.DATABASE_PATH || path.join(getDataDir(), "tencheck.sqlite");
}

export function getDb(): DbHandles {
  if (!defaultHandles) {
    // Shared across the sqlite-file and :memory: fallback so a failed open
    // still replicates scans for GET on other isolates.
    const scanStore = createDefaultScanStore();
    try {
      defaultHandles = openDb(getDatabasePath(), { scanStore });
    } catch (error) {
      // Vercel serverless is writable only under /tmp; native sqlite may still
      // fail to open a file there. Fall back to an in-memory DB for preview.
      if (!process.env.VERCEL) throw error;
      defaultHandles = openDb(":memory:", { scanStore });
    }
  }
  return defaultHandles;
}

export function resetDefaultDb(): void {
  defaultHandles = null;
}
