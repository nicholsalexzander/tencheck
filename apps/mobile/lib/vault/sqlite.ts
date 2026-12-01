import type { SqlDriver, SqlValue } from "@tencheck/shared";
import type { SQLiteBindValue, SQLiteDatabase } from "expo-sqlite";

export function createExpoSqliteDriver(db: SQLiteDatabase): SqlDriver {
  return {
    async exec(sql: string) {
      await db.execAsync(sql);
    },
    async run(sql: string, params: SqlValue[] = []) {
      const result = await db.runAsync(sql, params as SQLiteBindValue[]);
      return { changes: result.changes };
    },
    async get<T>(sql: string, params: SqlValue[] = []) {
      const row = await db.getFirstAsync<T>(sql, params as SQLiteBindValue[]);
      return row ?? undefined;
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return db.getAllAsync<T>(sql, params as SQLiteBindValue[]);
    },
  };
}
