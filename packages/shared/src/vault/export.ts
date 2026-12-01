import {
  parseVaultExportDocument,
  VAULT_SCHEMA_VERSION,
  type ImportResult,
  type VaultExportDocument,
  type VaultItem,
  type ValueSnapshot,
} from "./types";
import type { PhotoStore } from "./photos";
import { readZip, writeZip, zipLooksLike, type ZipEntry } from "./zip";

const JSON_NAME = "vault.json";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export type VaultExportResult = {
  document: VaultExportDocument;
  json: string;
  zip: Uint8Array | null;
};

function photoZipName(itemId: string, side: "front" | "back"): string {
  return `photos/${itemId}-${side}.jpg`;
}

export function serializeVault(
  items: VaultItem[],
  snapshots: ValueSnapshot[],
  photos: "skipped" | "zipped",
  exportedAt = new Date().toISOString(),
): VaultExportDocument {
  return {
    schemaVersion: VAULT_SCHEMA_VERSION,
    exportedAt,
    items,
    snapshots,
    photos,
  };
}

export async function buildVaultExport(input: {
  items: VaultItem[];
  snapshots: ValueSnapshot[];
  includePhotos?: boolean;
  photoStore?: PhotoStore;
  exportedAt?: string;
}): Promise<VaultExportResult> {
  const includePhotos = Boolean(input.includePhotos);
  const document = serializeVault(
    input.items,
    input.snapshots,
    includePhotos ? "zipped" : "skipped",
    input.exportedAt,
  );
  const json = `${JSON.stringify(document, null, 2)}\n`;
  if (!includePhotos) return { document, json, zip: null };

  const entries: ZipEntry[] = [{ name: JSON_NAME, data: encoder.encode(json) }];
  if (input.photoStore?.read) {
    for (const item of input.items) {
      for (const side of ["front", "back"] as const) {
        const uri = side === "front" ? item.photos.frontUri : item.photos.backUri;
        if (!uri) continue;
        const bytes = await input.photoStore.read(uri);
        if (bytes && bytes.length) entries.push({ name: photoZipName(item.id, side), data: bytes });
      }
    }
  }
  return { document, json, zip: writeZip(entries) };
}

export type ParsedVaultImport = {
  document: VaultExportDocument;
  photos: Map<string, Uint8Array>;
};

export function parseVaultImportBytes(bytes: Uint8Array): ParsedVaultImport {
  if (zipLooksLike(bytes)) {
    const entries = readZip(bytes);
    const jsonEntry = entries.find((e) => e.name === JSON_NAME || e.name.endsWith("/vault.json"));
    if (!jsonEntry) throw new Error("ZIP is missing vault.json");
    const document = parseVaultExportDocument(JSON.parse(decoder.decode(jsonEntry.data)));
    const photos = new Map<string, Uint8Array>();
    for (const entry of entries) {
      if (entry.name === jsonEntry.name) continue;
      photos.set(entry.name, entry.data);
    }
    return { document, photos };
  }
  const document = parseVaultExportDocument(JSON.parse(decoder.decode(bytes)));
  return { document, photos: new Map() };
}

export function parseVaultImportJson(raw: unknown): VaultExportDocument {
  return parseVaultExportDocument(raw);
}

/**
 * Last-write-wins merge by id using updatedAt (ISO timestamps).
 * Tombstones are preserved so a backup can restore a soft-delete.
 */
export function mergeImportedItems(existing: VaultItem[], incoming: VaultItem[]): ImportResult & { items: VaultItem[] } {
  const byId = new Map(existing.map((item) => [item.id, item]));
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const item of incoming) {
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      added += 1;
      continue;
    }
    if (item.updatedAt > prev.updatedAt) {
      byId.set(item.id, item);
      updated += 1;
    } else {
      skipped += 1;
    }
  }
  return { added, updated, skipped, items: [...byId.values()] };
}

export function mergeImportedSnapshots(
  existing: ValueSnapshot[],
  incoming: ValueSnapshot[],
): ValueSnapshot[] {
  const byDate = new Map(existing.map((snap) => [snap.date, snap]));
  for (const snap of incoming) {
    const prev = byDate.get(snap.date);
    if (!prev) {
      byDate.set(snap.date, snap);
      continue;
    }
    if (snap.perItem.length >= prev.perItem.length) byDate.set(snap.date, snap);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export { photoZipName };
