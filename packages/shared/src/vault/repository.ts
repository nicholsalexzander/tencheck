import type { VaultItem, ValueSnapshot } from "./types";

/**
 * Device-local vault store. Implementations:
 * - MemoryVaultRepository — tests
 * - SqliteVaultRepository — expo-sqlite on device (or better-sqlite3 in CI)
 *
 * Sync-ready fields live on VaultItem; nothing here talks to the network.
 */
export interface VaultRepository {
  get(id: string): Promise<VaultItem | undefined>;
  getByScanId(scanId: string): Promise<VaultItem | undefined>;
  list(): Promise<VaultItem[]>;
  put(item: VaultItem): Promise<void>;
  getSnapshot(date: string): Promise<ValueSnapshot | undefined>;
  listSnapshots(): Promise<ValueSnapshot[]>;
  putSnapshot(snapshot: ValueSnapshot): Promise<void>;
}

export interface MigratingVaultRepository extends VaultRepository {
  migrate(): Promise<number>;
}

export function cloneVaultItem(item: VaultItem): VaultItem {
  return structuredClone(item);
}

export function cloneSnapshot(snapshot: ValueSnapshot): ValueSnapshot {
  return structuredClone(snapshot);
}
