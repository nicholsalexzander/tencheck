import { DEFAULT_GRADER, parseGraderId, resolveGrader, tryParseGraderId, type GraderId } from "@tencheck/shared";

export type KeyValueStore = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
};

export const DEFAULT_GRADER_KEY = "tencheck.default_grader";

export async function readDefaultGrader(store: KeyValueStore): Promise<GraderId> {
  const raw = await store.get(DEFAULT_GRADER_KEY);
  return tryParseGraderId(raw) ?? DEFAULT_GRADER;
}

export async function writeDefaultGrader(store: KeyValueStore, grader: GraderId): Promise<GraderId> {
  const next = parseGraderId(grader);
  await store.set(DEFAULT_GRADER_KEY, next);
  return next;
}

/** Per-scan override wins; otherwise the persisted default; otherwise PSA. */
export function graderForScan(perScan: unknown, userDefault: unknown): GraderId {
  return resolveGrader(perScan, userDefault);
}

export function memoryStore(seed: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...seed };
  return {
    data,
    async get(key) {
      return data[key] ?? null;
    },
    async set(key, value) {
      data[key] = value;
    },
  };
}
