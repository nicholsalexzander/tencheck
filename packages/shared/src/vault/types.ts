import { z } from "zod";
import { SAMPLE_PRICES_LABEL } from "../constants";
import { GRADER_IDS, type GraderId } from "../graders/ids";
import type { CompanyGradeTier } from "../graders/scales";

/** Bump when VaultItem / export shape changes. Stored on every item and export. */
export const VAULT_SCHEMA_VERSION = 1 as const;
export type VaultSchemaVersion = typeof VAULT_SCHEMA_VERSION;

export const VAULT_UNDO_WINDOW_MS = 10_000;

export const PRICE_PROVIDER_IDS = ["sample", "pricecharting", "cardhedge"] as const;
export type PriceProviderId = (typeof PRICE_PROVIDER_IDS)[number];

export const SAMPLE_PROVIDER_ID = "sample" as const;
export const PRICECHARTING_PROVIDER_ID = "pricecharting" as const;
export const CARD_HEDGE_PROVIDER_ID = "cardhedge" as const;

const graderEnum = z.enum(GRADER_IDS);

export const vaultSyncMetaSchema = z.object({
  /** True when local state has not been pushed to a future account sync. */
  dirty: z.boolean(),
  lastSyncedAt: z.string().nullable(),
});
export type VaultSyncMeta = z.infer<typeof vaultSyncMetaSchema>;

export const vaultCardIdentitySchema = z.object({
  name: z.string().min(1),
  /** Game or sport, e.g. "pokemon" or "sports". */
  gameOrSport: z.string().min(1),
  set: z.string().min(1),
  number: z.string().nullable(),
  year: z.number().int().nullable(),
  variant: z.string().nullable(),
  /** Sample table id when the card came from the preview catalog. */
  sampleCardId: z.string().nullable(),
});
export type VaultCardIdentity = z.infer<typeof vaultCardIdentitySchema>;

export const vaultGradeSchema = z.object({
  low: z.number(),
  high: z.number(),
  /** Grade used for value lookup (most likely, else high). */
  predicted: z.number(),
  label: z.string(),
  confidence: z.number().min(0).max(1),
  tier: z.enum(["standard", "pristine"]),
});
export type VaultGrade = z.infer<typeof vaultGradeSchema> & { tier: CompanyGradeTier };

export const vaultPhotosSchema = z.object({
  frontUri: z.string().nullable(),
  backUri: z.string().nullable(),
});
export type VaultPhotos = z.infer<typeof vaultPhotosSchema>;

export const vaultValueSchema = z.object({
  amount: z.number(),
  currency: z.literal("USD"),
  /** Price provider id that produced this amount. */
  source: z.string(),
  isSample: z.boolean(),
});
export type VaultValue = z.infer<typeof vaultValueSchema>;

export const vaultItemSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable(),
  schemaVersion: z.literal(VAULT_SCHEMA_VERSION),
  ownerId: z.string().nullable(),
  sync: vaultSyncMetaSchema,
  card: vaultCardIdentitySchema,
  grader: graderEnum,
  grade: vaultGradeSchema,
  photos: vaultPhotosSchema,
  scanDate: z.string(),
  scanId: z.string().nullable(),
  value: vaultValueSchema,
});
export type VaultItem = z.infer<typeof vaultItemSchema>;

export const valueSnapshotPerItemSchema = z.object({
  itemId: z.string(),
  value: z.number(),
});

export const valueSnapshotSchema = z.object({
  /** Local calendar day, YYYY-MM-DD. At most one snapshot per day. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  perItem: z.array(valueSnapshotPerItemSchema),
  collectionTotal: z.number(),
  providerId: z.string(),
  isSample: z.boolean(),
});
export type ValueSnapshot = z.infer<typeof valueSnapshotSchema>;

export const priceQuoteSchema = z.object({
  itemId: z.string(),
  amount: z.number(),
  currency: z.literal("USD"),
  grader: graderEnum,
  grade: z.number(),
  gradeLabel: z.string(),
  providerId: z.string(),
  isSample: z.boolean(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceLabel: z.string(),
});
export type PriceQuote = z.infer<typeof priceQuoteSchema>;

export const vaultExportDocumentSchema = z.object({
  schemaVersion: z.literal(VAULT_SCHEMA_VERSION),
  exportedAt: z.string(),
  items: z.array(vaultItemSchema),
  snapshots: z.array(valueSnapshotSchema),
  photos: z.enum(["skipped", "zipped"]),
});
export type VaultExportDocument = z.infer<typeof vaultExportDocumentSchema>;

export type PriceLookupItem = {
  id: string;
  name: string;
  set: string;
  year: number | null;
  number: string | null;
  variant: string | null;
  gameOrSport: string;
  sampleCardId: string | null;
  gradeTier?: CompanyGradeTier;
  gradeLabel?: string;
};

export type NewVaultItemInput = {
  id?: string;
  ownerId?: string | null;
  card: VaultCardIdentity;
  grader: GraderId;
  grade: VaultGrade;
  photos: VaultPhotos;
  scanDate: string;
  scanId?: string | null;
};

export type VaultSortField = "value" | "date" | "grade";
export type VaultSortDirection = "asc" | "desc";

export type VaultQuery = {
  includeDeleted?: boolean;
  grader?: GraderId;
  gameOrSport?: string;
  set?: string;
  sort?: { field: VaultSortField; direction: VaultSortDirection };
};

export type HistoryRange = "7d" | "30d" | "90d" | "all";

export type HistoryPoint = {
  date: string;
  total: number;
  providerId: string;
  isSample: boolean;
};

export type RefreshResult = {
  date: string;
  snapshot: ValueSnapshot;
  created: boolean;
};

export type ImportResult = {
  added: number;
  updated: number;
  skipped: number;
};

export const SAMPLE_PRICE_SOURCE_LABEL = SAMPLE_PRICES_LABEL;

export function newVaultId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function parseVaultItem(input: unknown): VaultItem {
  return vaultItemSchema.parse(input);
}

export function parseValueSnapshot(input: unknown): ValueSnapshot {
  return valueSnapshotSchema.parse(input);
}

export function parseVaultExportDocument(input: unknown): VaultExportDocument {
  return vaultExportDocumentSchema.parse(input);
}

export function toPriceLookupItem(item: VaultItem): PriceLookupItem {
  return {
    id: item.id,
    name: item.card.name,
    set: item.card.set,
    year: item.card.year,
    number: item.card.number,
    variant: item.card.variant,
    gameOrSport: item.card.gameOrSport,
    sampleCardId: item.card.sampleCardId,
    gradeTier: item.grade.tier,
    gradeLabel: item.grade.label,
  };
}
