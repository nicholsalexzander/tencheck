import type { scans } from "./schema";

export type ScanReplicaRow = typeof scans.$inferSelect;

export type ScanReplicaRecord = {
  deviceId: string;
  scan: ScanReplicaRow;
};

/**
 * Cross-instance scan lookup. Local SQLite (and Vercel /tmp or :memory:) is
 * per-process; a replica store is how GET /api/scans/:id finds a row that
 * POST wrote on a different serverless isolate.
 *
 * Records are JSON metadata only — never image bytes, paths to secrets, or keys.
 */
export interface ScanStore {
  put(record: ScanReplicaRecord): Promise<void>;
  get(id: string): Promise<ScanReplicaRecord | null>;
}

export type RuntimeCacheLike = {
  get: (key: string) => Promise<unknown>;
  set: (
    key: string,
    value: unknown,
    opts?: { ttl?: number; tags?: string[]; name?: string },
  ) => Promise<unknown>;
};

const REPLICA_TTL_SECONDS = 60 * 60 * 24 * 7;
const RUNTIME_CACHE_NAMESPACE = "tencheck-scans";

export function cloneScanReplica(record: ScanReplicaRecord): ScanReplicaRecord {
  return {
    deviceId: record.deviceId,
    scan: {
      id: record.scan.id,
      userId: record.scan.userId,
      cardId: record.scan.cardId,
      grader: record.scan.grader,
      graderDefaulted: record.scan.graderDefaulted ?? false,
      graderSource: record.scan.graderSource ?? "request",
      frontPath: record.scan.frontPath,
      backPath: record.scan.backPath,
      estimateJson: record.scan.estimateJson,
      modelVersion: record.scan.modelVersion,
      costUsd: record.scan.costUsd,
      verdictJson: record.scan.verdictJson,
      sharePath: record.scan.sharePath,
      createdAt: record.scan.createdAt,
    },
  };
}

export function isScanReplicaRecord(value: unknown): value is ScanReplicaRecord {
  if (!value || typeof value !== "object") return false;
  const deviceId = (value as { deviceId?: unknown }).deviceId;
  const scan = (value as { scan?: unknown }).scan;
  if (typeof deviceId !== "string" || !scan || typeof scan !== "object") return false;
  const row = scan as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.userId === "string" &&
    typeof row.cardId === "string" &&
    typeof row.grader === "string" &&
    typeof row.frontPath === "string" &&
    typeof row.estimateJson === "string" &&
    typeof row.modelVersion === "string" &&
    typeof row.costUsd === "number" &&
    typeof row.verdictJson === "string" &&
    typeof row.createdAt === "string" &&
    (row.backPath === null || typeof row.backPath === "string") &&
    (row.sharePath === null || typeof row.sharePath === "string")
  );
}

export function createNoopScanStore(): ScanStore {
  return {
    async put() {},
    async get() {
      return null;
    },
  };
}

export function createMemoryScanStore(
  records: Map<string, ScanReplicaRecord> = new Map(),
): ScanStore {
  return {
    async put(record) {
      records.set(record.scan.id, cloneScanReplica(record));
    },
    async get(id) {
      const hit = records.get(id);
      return hit ? cloneScanReplica(hit) : null;
    },
  };
}

export function createRuntimeCacheScanStore(cache?: RuntimeCacheLike): ScanStore {
  let resolved: Promise<RuntimeCacheLike | null> | null = null;

  const resolveCache = (): Promise<RuntimeCacheLike | null> => {
    if (cache) return Promise.resolve(cache);
    resolved ??= loadVercelRuntimeCache();
    return resolved;
  };

  return {
    async put(record) {
      const client = await resolveCache();
      if (!client) return;
      const payload = cloneScanReplica(record);
      await client.set(payload.scan.id, payload, {
        ttl: REPLICA_TTL_SECONDS,
        tags: [`scan:${payload.scan.id}`],
        name: "scan-replica",
      });
    },
    async get(id) {
      const client = await resolveCache();
      if (!client) return null;
      const hit = await client.get(id);
      if (!isScanReplicaRecord(hit)) return null;
      return cloneScanReplica(hit);
    },
  };
}

async function loadVercelRuntimeCache(): Promise<RuntimeCacheLike | null> {
  try {
    const mod = (await import("@vercel/functions")) as { getCache?: (opts?: { namespace?: string }) => RuntimeCacheLike };
    if (typeof mod.getCache !== "function") return null;
    return mod.getCache({ namespace: RUNTIME_CACHE_NAMESPACE });
  } catch {
    return null;
  }
}

/** SQLite for local/dev. Runtime Cache on Vercel — no extra env var or paid store. */
export function createDefaultScanStore(): ScanStore {
  if (process.env.VERCEL) return createRuntimeCacheScanStore();
  return createNoopScanStore();
}

export async function replicateScan(store: ScanStore, record: ScanReplicaRecord): Promise<void> {
  try {
    await store.put(cloneScanReplica(record));
  } catch {
    // Best-effort. Local sqlite already has the row; a replica miss only
    // affects other isolates.
  }
}

export async function lookupReplicatedScan(
  store: ScanStore,
  id: string,
): Promise<ScanReplicaRecord | null> {
  try {
    const record = await store.get(id);
    return record && isScanReplicaRecord(record) ? record : null;
  } catch {
    return null;
  }
}
