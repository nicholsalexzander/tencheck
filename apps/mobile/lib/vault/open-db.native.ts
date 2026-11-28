import { MemoryVaultRepository, SqliteVaultRepository } from "@tencheck/shared";
import { createExpoSqliteDriver } from "./sqlite";

const DB_NAME = "tencheck-vault.db";

export async function openVaultRepo() {
  try {
    const SQLite = await import("expo-sqlite");
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    const repo = new SqliteVaultRepository(createExpoSqliteDriver(db));
    await repo.migrate();
    return repo;
  } catch {
    return new MemoryVaultRepository();
  }
}
