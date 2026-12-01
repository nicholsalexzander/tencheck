import { VAULT_SCHEMA_VERSION, type NewVaultItemInput, type VaultItem } from "./types";
import type { GraderId } from "../graders/ids";

export function sampleInput(overrides: Partial<NewVaultItemInput> & { grader?: GraderId } = {}): NewVaultItemInput {
  return {
    card: {
      name: "Charizard Holo",
      gameOrSport: "pokemon",
      set: "Base Set",
      number: "4",
      year: 1999,
      variant: "Unlimited Holo",
      sampleCardId: "charizard-base-holo",
      ...overrides.card,
    },
    grader: overrides.grader ?? "PSA",
    grade: {
      low: 8,
      high: 9,
      predicted: 9,
      label: `${overrides.grader ?? "PSA"} 9`,
      confidence: 0.82,
      tier: "standard",
      ...overrides.grade,
    },
    photos: {
      frontUri: "file:///tmp/front.jpg",
      backUri: "file:///tmp/back.jpg",
      ...overrides.photos,
    },
    scanDate: overrides.scanDate ?? "2026-11-20T15:00:00.000Z",
    scanId: overrides.scanId ?? null,
    ownerId: overrides.ownerId ?? null,
    id: overrides.id,
  };
}

export function jordanInput(): NewVaultItemInput {
  return sampleInput({
    card: {
      name: "Michael Jordan Rookie",
      gameOrSport: "sports",
      set: "Fleer",
      number: "57",
      year: 1986,
      variant: null,
      sampleCardId: "jordan-1986-fleer",
    },
    grader: "PSA",
    grade: {
      low: 7,
      high: 8,
      predicted: 8,
      label: "PSA 8",
      confidence: 0.7,
      tier: "standard",
    },
    scanDate: "2026-11-18T12:00:00.000Z",
    scanId: "scan-jordan",
  });
}

export function gengarCgcInput(): NewVaultItemInput {
  return sampleInput({
    card: {
      name: "Gengar Holo",
      gameOrSport: "pokemon",
      set: "Fossil",
      number: "5",
      year: 1999,
      variant: "Holo",
      sampleCardId: "gengar-fossil-holo",
    },
    grader: "CGC",
    grade: {
      low: 9,
      high: 9.5,
      predicted: 9.5,
      label: "CGC 9.5",
      confidence: 0.77,
      tier: "standard",
    },
    scanDate: "2026-11-19T08:00:00.000Z",
    scanId: "scan-gengar",
  });
}

export function rawItem(partial: Partial<VaultItem> = {}): VaultItem {
  const input = sampleInput();
  return {
    id: "00000000-0000-4000-8000-000000000001",
    createdAt: "2026-11-20T15:00:00.000Z",
    updatedAt: "2026-11-20T15:00:00.000Z",
    deletedAt: null,
    schemaVersion: VAULT_SCHEMA_VERSION,
    ownerId: null,
    sync: { dirty: true, lastSyncedAt: null },
    card: input.card,
    grader: "PSA",
    grade: input.grade,
    photos: input.photos,
    scanDate: input.scanDate,
    scanId: null,
    value: { amount: 420, currency: "USD", source: "sample", isSample: true },
    ...partial,
  };
}
