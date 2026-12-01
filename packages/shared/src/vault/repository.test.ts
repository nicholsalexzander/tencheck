import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { gengarCgcInput, jordanInput, rawItem, sampleInput } from "./fixtures";
import { MemoryVaultRepository } from "./memory";
import { applyVaultQuery, totalValue } from "./queries";
import { SampleProvider } from "./providers";
import { applyVaultMigrations, SqliteVaultRepository, type SqlDriver, type SqlValue } from "./sql";
import { VaultService } from "./service";
import type { VaultRepository } from "./repository";
import type { VaultItem } from "./types";

function betterSqliteDriver(db: Database.Database): SqlDriver {
  return {
    async exec(sql: string) {
      db.exec(sql);
    },
    async run(sql: string, params: SqlValue[] = []) {
      const info = db.prepare(sql).run(...params);
      return { changes: info.changes };
    },
    async get<T>(sql: string, params: SqlValue[] = []) {
      return db.prepare(sql).get(...params) as T | undefined;
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return db.prepare(sql).all(...params) as T[];
    },
  };
}

async function sqliteRepo(): Promise<SqliteVaultRepository> {
  const db = new Database(":memory:");
  const repo = new SqliteVaultRepository(betterSqliteDriver(db));
  await repo.migrate();
  return repo;
}

function service(repo: VaultRepository) {
  return new VaultService(repo, new SampleProvider(), undefined, {
    timeZone: "UTC",
    now: () => new Date("2026-11-28T15:00:00.000Z"),
  });
}

describe.each([
  ["memory", async () => new MemoryVaultRepository()],
  ["sqlite", sqliteRepo],
] as const)("%s repository", (_name, makeRepo) => {
  it("creates, reads, and updates items", async () => {
    const vault = service(await makeRepo());
    const saved = await vault.save(sampleInput({ scanId: "scan-a" }));
    expect(saved.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(saved.schemaVersion).toBe(1);
    expect(saved.ownerId).toBeNull();
    expect(saved.sync.dirty).toBe(true);
    expect(saved.deletedAt).toBeNull();
    expect(saved.grader).toBe("PSA");
    expect(saved.value.isSample).toBe(true);
    expect(saved.value.currency).toBe("USD");

    const loaded = await vault.get(saved.id);
    expect(loaded?.card.name).toBe("Charizard Holo");
    expect(loaded?.grade.predicted).toBe(9);

    const again = await vault.save(sampleInput({ scanId: "scan-a", grade: { ...sampleInput().grade, predicted: 8, label: "PSA 8" } }));
    expect(again.id).toBe(saved.id);
    expect(again.grade.predicted).toBe(8);
    expect(again.createdAt).toBe(saved.createdAt);
  });

  it("soft-deletes and restores within the undo path", async () => {
    const vault = service(await makeRepo());
    const saved = await vault.save(sampleInput({ scanId: "gone" }));
    const removed = await vault.remove(saved.id);
    expect(removed.deletedAt).toBeTruthy();
    expect(await vault.list()).toHaveLength(0);
    expect(await vault.get(saved.id)).toMatchObject({ id: saved.id, deletedAt: removed.deletedAt });

    const restored = await vault.restore(saved.id);
    expect(restored.deletedAt).toBeNull();
    expect(await vault.list()).toHaveLength(1);

    await vault.remove(saved.id);
    expect(await vault.getByScanId("gone")).toBeUndefined();
    await vault.restore(saved.id);
    expect((await vault.getByScanId("gone"))?.id).toBe(saved.id);
  });

  it("sorts and filters by grader, game/sport, and set", async () => {
    const vault = service(await makeRepo());
    await vault.save(sampleInput({ scanId: "c" }));
    await vault.save(jordanInput());
    await vault.save(gengarCgcInput());

    const psa = await vault.list({ grader: "PSA" });
    expect(psa.map((i) => i.card.sampleCardId)).toEqual(
      expect.arrayContaining(["charizard-base-holo", "jordan-1986-fleer"]),
    );
    expect(psa.every((i) => i.grader === "PSA")).toBe(true);

    const sports = await vault.list({ gameOrSport: "sports" });
    expect(sports).toHaveLength(1);
    expect(sports[0]!.card.set).toBe("Fleer");

    const fossil = await vault.list({ set: "Fossil" });
    expect(fossil).toHaveLength(1);
    expect(fossil[0]!.grader).toBe("CGC");

    const byValueDesc = await vault.list({ sort: { field: "value", direction: "desc" } });
    expect(byValueDesc[0]!.value.amount).toBeGreaterThanOrEqual(byValueDesc[1]!.value.amount);

    const byDateAsc = await vault.list({ sort: { field: "date", direction: "asc" } });
    expect(byDateAsc.map((i) => i.scanDate)).toEqual(
      [...byDateAsc].map((i) => i.scanDate).sort((a, b) => a.localeCompare(b)),
    );

    const byGradeDesc = await vault.list({ sort: { field: "grade", direction: "desc" } });
    expect(byGradeDesc[0]!.grade.predicted).toBeGreaterThanOrEqual(byGradeDesc[1]!.grade.predicted);

    const combo = await vault.list({
      grader: "PSA",
      gameOrSport: "pokemon",
      sort: { field: "value", direction: "asc" },
    });
    expect(combo).toHaveLength(1);
    expect(combo[0]!.card.sampleCardId).toBe("charizard-base-holo");
  });
});

describe("query helpers", () => {
  it("totals active items only", () => {
    const items: VaultItem[] = [
      rawItem({ id: "a", value: { amount: 10, currency: "USD", source: "sample", isSample: true } }),
      rawItem({
        id: "b",
        deletedAt: "2026-11-28T00:00:00.000Z",
        value: { amount: 999, currency: "USD", source: "sample", isSample: true },
      }),
      rawItem({
        id: "c",
        grader: "CGC",
        value: { amount: 5, currency: "USD", source: "sample", isSample: true },
      }),
    ];
    expect(totalValue(items)).toBe(15);
    expect(totalValue(items, { grader: "CGC" })).toBe(5);
    expect(applyVaultQuery(items, { includeDeleted: true })).toHaveLength(3);
  });
});

describe("sqlite migrations", () => {
  it("migrates from an empty database and is idempotent", async () => {
    const db = new Database(":memory:");
    const driver = betterSqliteDriver(db);
    const tablesBefore = driver.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table'",
    );
    expect((await tablesBefore).map((t) => t.name)).toEqual([]);

    const v1 = await applyVaultMigrations(driver);
    expect(v1).toBe(1);
    const names = (await driver.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map(
      (t) => t.name,
    );
    expect(names).toEqual(
      expect.arrayContaining(["schema_migrations", "vault_items", "vault_snapshots"]),
    );

    const v1again = await applyVaultMigrations(driver);
    expect(v1again).toBe(1);
    const versions = await driver.all<{ version: number }>("SELECT version FROM schema_migrations");
    expect(versions).toEqual([{ version: 1 }]);
  });
});
