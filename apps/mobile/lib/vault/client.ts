import {
  MemoryVaultRepository,
  SqliteVaultRepository,
  VaultService,
  createPriceProvider,
  mapInternalGrade,
  type GraderId,
  type NewVaultItemInput,
  type VaultItem,
} from "@tencheck/shared";
import Constants from "expo-constants";
import type { ScanPayload } from "../types";
import { DocumentPhotoStore } from "./photos";
import { createExpoSqliteDriver } from "./sqlite";

const DB_NAME = "tencheck-vault.db";

let servicePromise: Promise<VaultService> | null = null;

function extraPriceProvider(): string | undefined {
  const extra = Constants.expoConfig?.extra as { priceProvider?: string } | undefined;
  return extra?.priceProvider;
}

function providerId(): string {
  return (
    extraPriceProvider() ||
    (typeof process !== "undefined" ? process.env.EXPO_PUBLIC_PRICE_PROVIDER : undefined) ||
    "sample"
  );
}

async function openService(): Promise<VaultService> {
  const provider = createPriceProvider(providerId());
  const photos = new DocumentPhotoStore();
  try {
    const SQLite = await import("expo-sqlite");
    const db = await SQLite.openDatabaseAsync(DB_NAME);
    const repo = new SqliteVaultRepository(createExpoSqliteDriver(db));
    await repo.migrate();
    return new VaultService(repo, provider, photos);
  } catch {
    return new VaultService(new MemoryVaultRepository(), provider, photos);
  }
}

export function getVaultService(): Promise<VaultService> {
  if (!servicePromise) servicePromise = openService();
  return servicePromise;
}

export async function refreshVaultIfStale(now = new Date()) {
  const vault = await getVaultService();
  return vault.refreshIfStale(now);
}

export function vaultItemFromScan(scan: ScanPayload): NewVaultItemInput {
  const grader: GraderId = scan.grader ?? "PSA";
  const predicted = scan.estimate?.most_likely ?? scan.grade.high;
  const mapped = mapInternalGrade(predicted, grader, scan.grade.confidence);
  return {
    scanId: scan.id,
    card: {
      name: scan.card.cardName,
      gameOrSport: scan.card.category,
      set: scan.card.set,
      number: null,
      year: scan.card.year,
      variant: null,
      sampleCardId: scan.card.cardId,
    },
    grader,
    grade: {
      low: scan.grade.low,
      high: scan.grade.high,
      predicted,
      label: mapped.shortLabel,
      confidence: scan.grade.confidence,
      tier: mapped.tier,
    },
    photos: { frontUri: scan.front_uri, backUri: scan.back_uri },
    scanDate: scan.created_at,
  };
}

export async function saveScanToVault(scan: ScanPayload): Promise<VaultItem> {
  const vault = await getVaultService();
  return vault.save(vaultItemFromScan(scan));
}

export async function findVaultItemForScan(scanId: string): Promise<VaultItem | undefined> {
  const vault = await getVaultService();
  return vault.getByScanId(scanId);
}
