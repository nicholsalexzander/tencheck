import {
  SAMPLE_PRICES_LABEL,
  VAULT_SCHEMA_VERSION,
  type HistoryPoint,
  type VaultItem,
} from "@tencheck/shared";

function item(partial: {
  id: string;
  createdAt: string;
  amount: number;
  card: VaultItem["card"];
  grader: VaultItem["grader"];
  grade: VaultItem["grade"];
  photos: VaultItem["photos"];
  scanDate: string;
  scanId: string;
}): VaultItem {
  return {
    id: partial.id,
    createdAt: partial.createdAt,
    updatedAt: partial.createdAt,
    deletedAt: null,
    schemaVersion: VAULT_SCHEMA_VERSION,
    ownerId: null,
    sync: { dirty: true, lastSyncedAt: null },
    card: partial.card,
    grader: partial.grader,
    grade: partial.grade,
    photos: partial.photos,
    scanDate: partial.scanDate,
    scanId: partial.scanId,
    value: { amount: partial.amount, currency: "USD", source: "sample", isSample: true },
  };
}

/** Seeded Nightvault vault. Sample prices only. Sums to $1,284. */
export function demoVaultItems(): VaultItem[] {
  return [
    item({
      id: "demo-ember",
      createdAt: "2026-11-28T15:04:00.000Z",
      amount: 204,
      card: {
        name: "Ember Drake",
        gameOrSport: "pokemon",
        set: "Origin Set",
        number: "041/180",
        year: 2026,
        variant: null,
        sampleCardId: "charizard-base-holo",
      },
      grader: "PSA",
      grade: { low: 8, high: 9, predicted: 9, label: "PSA 9", confidence: 0.72, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-28T15:04:00.000Z",
      scanId: "demo",
    }),
    item({
      id: "demo-tide",
      createdAt: "2026-11-27T18:00:00.000Z",
      amount: 140,
      card: {
        name: "Tide Serpent",
        gameOrSport: "pokemon",
        set: "Origin Set",
        number: "087/180",
        year: 2026,
        variant: null,
        sampleCardId: "blastoise-base-holo",
      },
      grader: "CGC",
      grade: { low: 9, high: 10, predicted: 9, label: "CGC 9", confidence: 0.8, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-27T18:00:00.000Z",
      scanId: "demo-2",
    }),
    item({
      id: "demo-rivera",
      createdAt: "2026-11-24T12:00:00.000Z",
      amount: 38,
      card: {
        name: "J. Rivera, Rookie",
        gameOrSport: "sports",
        set: "Harbor City",
        number: "27",
        year: 2026,
        variant: "Rookie",
        sampleCardId: "luka-2018-prizm-silver",
      },
      grader: "SGC",
      grade: { low: 6, high: 7, predicted: 6, label: "SGC 6", confidence: 0.7, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-24T12:00:00.000Z",
      scanId: "demo-3",
    }),
    item({
      id: "demo-lynx",
      createdAt: "2026-11-22T10:00:00.000Z",
      amount: 220,
      card: {
        name: "Volt Lynx",
        gameOrSport: "pokemon",
        set: "Origin Set",
        number: "112/180",
        year: 2026,
        variant: null,
        sampleCardId: "gengar-fossil-holo",
      },
      grader: "PSA",
      grade: { low: 9, high: 10, predicted: 9, label: "PSA 9", confidence: 0.66, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-22T10:00:00.000Z",
      scanId: "demo-4",
    }),
    item({
      id: "demo-charizard",
      createdAt: "2026-11-20T15:00:00.000Z",
      amount: 420,
      card: {
        name: "Charizard Holo",
        gameOrSport: "pokemon",
        set: "Base Set",
        number: "4",
        year: 1999,
        variant: "Unlimited Holo",
        sampleCardId: "charizard-base-holo",
      },
      grader: "PSA",
      grade: { low: 8, high: 9, predicted: 9, label: "PSA 9", confidence: 0.82, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-20T15:00:00.000Z",
      scanId: "demo-5",
    }),
    item({
      id: "demo-blastoise",
      createdAt: "2026-11-18T12:00:00.000Z",
      amount: 160,
      card: {
        name: "Blastoise Holo",
        gameOrSport: "pokemon",
        set: "Base Set",
        number: "2",
        year: 1999,
        variant: "Holo",
        sampleCardId: "blastoise-base-holo",
      },
      grader: "CGC",
      grade: { low: 8, high: 9, predicted: 9, label: "CGC 9", confidence: 0.77, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-18T12:00:00.000Z",
      scanId: "demo-6",
    }),
    item({
      id: "demo-venusaur",
      createdAt: "2026-11-16T09:00:00.000Z",
      amount: 102,
      card: {
        name: "Venusaur Holo",
        gameOrSport: "pokemon",
        set: "Base Set",
        number: "15",
        year: 1999,
        variant: "Holo",
        sampleCardId: "venusaur-base-holo",
      },
      grader: "SGC",
      grade: { low: 8, high: 8.5, predicted: 8, label: "SGC 8", confidence: 0.71, tier: "standard" },
      photos: { frontUri: null, backUri: null },
      scanDate: "2026-11-16T09:00:00.000Z",
      scanId: "demo-7",
    }),
  ];
}

export function demoVaultTotal(): number {
  return demoVaultItems().reduce((sum, item) => sum + item.value.amount, 0);
}

/** 14 local days trending up to the live collection total. Sample prices. */
export function demoVaultHistory(): HistoryPoint[] {
  const total = demoVaultTotal();
  const start = 960;
  const days = [
    "2026-11-15",
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
    "2026-11-21",
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
  ];
  const wobble = [0, 8, -4, 40, -12, 55, -8, 70, -6, 48, -10, 62, -4, 0];
  return days.map((date, i) => {
    const t = i / (days.length - 1);
    const raw = start + (total - start) * t + (wobble[i] ?? 0);
    const value = i === days.length - 1 ? total : Math.round(raw);
    return { date, total: value, providerId: "sample", isSample: true };
  });
}

export const DEMO_VAULT_SAMPLE_LABEL = SAMPLE_PRICES_LABEL;
