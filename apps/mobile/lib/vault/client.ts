import {
  UNIDENTIFIED_CARD_NAME,
  VaultService,
  createPriceProvider,
  hasSamplePrices,
  mapInternalGrade,
  DEFAULT_GRADER,
  tryParseGraderId,
  type GraderId,
  type NewVaultItemInput,
  type VaultItem,
} from "@tencheck/shared";
import Constants from "expo-constants";
import type { ScanPayload } from "../types";
import { DocumentPhotoStore } from "./photos";
import { openVaultRepo } from "./open-db";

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
  const repo = await openVaultRepo();
  return new VaultService(repo, provider, photos);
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
  const grader: GraderId = tryParseGraderId(scan.grader) ?? DEFAULT_GRADER;
  const predicted = scan.estimate?.most_likely ?? scan.grade.high ?? 1;
  const mapped = mapInternalGrade(predicted, grader, scan.grade.confidence ?? 0);
  return {
    scanId: scan.id,
    card: {
      name: scan.card.cardName || UNIDENTIFIED_CARD_NAME,
      gameOrSport: hasSamplePrices(scan.card.cardId) ? scan.card.category : "unknown",
      set: scan.card.set || "Unknown",
      number: null,
      year: scan.card.year || null,
      variant: null,
      sampleCardId: hasSamplePrices(scan.card.cardId) ? scan.card.cardId : null,
    },
    grader,
    grade: {
      low: scan.grade.low ?? 1,
      high: scan.grade.high ?? 1,
      predicted,
      label: mapped.shortLabel,
      confidence: scan.grade.confidence ?? 0,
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
