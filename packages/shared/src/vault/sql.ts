import { parseValueSnapshot, parseVaultItem, type VaultItem, type ValueSnapshot } from "./types";
import { cloneSnapshot, cloneVaultItem, type MigratingVaultRepository } from "./repository";

export type SqlValue = string | number | null;

export type SqlDriver = {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  get<T>(sql: string, params?: SqlValue[]): Promise<T | undefined>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
};

type ItemRow = { payload: string };
type SnapshotRow = { payload: string };
type VersionRow = { version: number };

export const VAULT_MIGRATION_VERSION = 1;

const MIGRATION_V1 = `
CREATE TABLE IF NOT EXISTS vault_items (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  schema_version INTEGER NOT NULL,
  owner_id TEXT,
  dirty INTEGER NOT NULL DEFAULT 1,
  grader TEXT NOT NULL,
  game_or_sport TEXT NOT NULL,
  set_name TEXT NOT NULL,
  predicted_grade REAL NOT NULL,
  value_amount REAL NOT NULL,
  scan_date TEXT NOT NULL,
  scan_id TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vault_items_scan_id ON vault_items (scan_id);
CREATE INDEX IF NOT EXISTS vault_items_grader ON vault_items (grader);
CREATE INDEX IF NOT EXISTS vault_items_set ON vault_items (set_name);
CREATE INDEX IF NOT EXISTS vault_items_deleted ON vault_items (deleted_at);
CREATE TABLE IF NOT EXISTS vault_snapshots (
  date TEXT PRIMARY KEY NOT NULL,
  collection_total REAL NOT NULL,
  provider_id TEXT NOT NULL,
  is_sample INTEGER NOT NULL,
  payload TEXT NOT NULL
);
`;

/**
 * Apply migrations from an empty (or older) database.
 * Uses a version table so later schema bumps can append.
 */
export async function applyVaultMigrations(driver: SqlDriver): Promise<number> {
  await driver.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);
  const rows = await driver.all<VersionRow>("SELECT version FROM schema_migrations ORDER BY version ASC");
  const current = rows.length ? rows[rows.length - 1]!.version : 0;
  if (current < 1) {
    await driver.exec(MIGRATION_V1);
    await driver.run("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)", [
      VAULT_MIGRATION_VERSION,
      new Date().toISOString(),
    ]);
  }
  const latest = await driver.get<VersionRow>("SELECT MAX(version) AS version FROM schema_migrations");
  return latest?.version ?? VAULT_MIGRATION_VERSION;
}

function itemParams(item: VaultItem): SqlValue[] {
  return [
    item.id,
    item.createdAt,
    item.updatedAt,
    item.deletedAt,
    item.schemaVersion,
    item.ownerId,
    item.sync.dirty ? 1 : 0,
    item.grader,
    item.card.gameOrSport,
    item.card.set,
    item.grade.predicted,
    item.value.amount,
    item.scanDate,
    item.scanId,
    JSON.stringify(item),
  ];
}

export class SqliteVaultRepository implements MigratingVaultRepository {
  constructor(private readonly driver: SqlDriver) {}

  async migrate(): Promise<number> {
    return applyVaultMigrations(this.driver);
  }

  async get(id: string): Promise<VaultItem | undefined> {
    const row = await this.driver.get<ItemRow>("SELECT payload FROM vault_items WHERE id = ?", [id]);
    return row ? cloneVaultItem(parseVaultItem(JSON.parse(row.payload))) : undefined;
  }

  async getByScanId(scanId: string): Promise<VaultItem | undefined> {
    const row = await this.driver.get<ItemRow>(
      "SELECT payload FROM vault_items WHERE scan_id = ? ORDER BY updated_at DESC LIMIT 1",
      [scanId],
    );
    return row ? cloneVaultItem(parseVaultItem(JSON.parse(row.payload))) : undefined;
  }

  async list(): Promise<VaultItem[]> {
    const rows = await this.driver.all<ItemRow>("SELECT payload FROM vault_items");
    return rows.map((row) => cloneVaultItem(parseVaultItem(JSON.parse(row.payload))));
  }

  async put(item: VaultItem): Promise<void> {
    const payload = cloneVaultItem(item);
    await this.driver.run(
      `INSERT INTO vault_items (
        id, created_at, updated_at, deleted_at, schema_version, owner_id, dirty,
        grader, game_or_sport, set_name, predicted_grade, value_amount, scan_date, scan_id, payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        created_at = excluded.created_at,
        updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at,
        schema_version = excluded.schema_version,
        owner_id = excluded.owner_id,
        dirty = excluded.dirty,
        grader = excluded.grader,
        game_or_sport = excluded.game_or_sport,
        set_name = excluded.set_name,
        predicted_grade = excluded.predicted_grade,
        value_amount = excluded.value_amount,
        scan_date = excluded.scan_date,
        scan_id = excluded.scan_id,
        payload = excluded.payload`,
      itemParams(payload),
    );
  }

  async getSnapshot(date: string): Promise<ValueSnapshot | undefined> {
    const row = await this.driver.get<SnapshotRow>("SELECT payload FROM vault_snapshots WHERE date = ?", [date]);
    return row ? cloneSnapshot(parseValueSnapshot(JSON.parse(row.payload))) : undefined;
  }

  async listSnapshots(): Promise<ValueSnapshot[]> {
    const rows = await this.driver.all<SnapshotRow>("SELECT payload FROM vault_snapshots ORDER BY date ASC");
    return rows.map((row) => cloneSnapshot(parseValueSnapshot(JSON.parse(row.payload))));
  }

  async putSnapshot(snapshot: ValueSnapshot): Promise<void> {
    const payload = cloneSnapshot(snapshot);
    await this.driver.run(
      `INSERT INTO vault_snapshots (date, collection_total, provider_id, is_sample, payload)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(date) DO UPDATE SET
         collection_total = excluded.collection_total,
         provider_id = excluded.provider_id,
         is_sample = excluded.is_sample,
         payload = excluded.payload`,
      [
        payload.date,
        payload.collectionTotal,
        payload.providerId,
        payload.isSample ? 1 : 0,
        JSON.stringify(payload),
      ],
    );
  }
}
