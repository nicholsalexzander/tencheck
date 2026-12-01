import { cloneSnapshot, cloneVaultItem, type VaultRepository } from "./repository";
import type { VaultItem, ValueSnapshot } from "./types";

/** In-memory store for tests and as a web fallback. Not durable. */
export class MemoryVaultRepository implements VaultRepository {
  private items = new Map<string, VaultItem>();
  private snapshots = new Map<string, ValueSnapshot>();

  async get(id: string): Promise<VaultItem | undefined> {
    const item = this.items.get(id);
    return item ? cloneVaultItem(item) : undefined;
  }

  async getByScanId(scanId: string): Promise<VaultItem | undefined> {
    for (const item of this.items.values()) {
      if (item.scanId === scanId) return cloneVaultItem(item);
    }
    return undefined;
  }

  async list(): Promise<VaultItem[]> {
    return [...this.items.values()].map(cloneVaultItem);
  }

  async put(item: VaultItem): Promise<void> {
    this.items.set(item.id, cloneVaultItem(item));
  }

  async getSnapshot(date: string): Promise<ValueSnapshot | undefined> {
    const snap = this.snapshots.get(date);
    return snap ? cloneSnapshot(snap) : undefined;
  }

  async listSnapshots(): Promise<ValueSnapshot[]> {
    return [...this.snapshots.values()].map(cloneSnapshot);
  }

  async putSnapshot(snapshot: ValueSnapshot): Promise<void> {
    this.snapshots.set(snapshot.date, cloneSnapshot(snapshot));
  }
}
