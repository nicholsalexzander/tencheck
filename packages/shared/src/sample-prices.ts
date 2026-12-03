import { SAMPLE_PRICES_LABEL } from "./constants";
import { DEFAULT_GRADER, type GraderId } from "./graders/ids";

export type CardCategory = "pokemon" | "sports";

/**
 * Per-company graded values used by verdict math.
 *
 * PriceCharting / SportsCardsPro product APIs document CGC and SGC fields
 * (ungraded, grade 9, PSA/CGC/SGC 10, plus related 10-tier keys) for a future
 * licensed feed. No feed is wired here. No API keys. All figures below are
 * checked-in SAMPLE prices, not live market data.
 */
export type CompanyGradedValues = {
  raw: number;
  psa9: number;
  psa10: number;
  cgc9: number;
  cgc10: number;
  cgcPristine10: number;
  sgc9: number;
  sgc10: number;
  sgcPristine10: number;
};

export type SampleCard = {
  id: string;
  name: string;
  set: string;
  year: number;
  category: CardCategory;
  /** Illustrative ungraded / raw value in USD. */
  raw: number;
  /**
   * PSA 9 sample value. Kept as `grade9` so existing screens that read
   * `card.grade9` stay on PSA without a UI redesign.
   */
  grade9: number;
  /** PSA 10 sample value. Alias of `psa10` for existing screens. */
  grade10: number;
  psa9: number;
  psa10: number;
  cgc9: number;
  cgc10: number;
  cgcPristine10: number;
  sgc9: number;
  sgc10: number;
  sgcPristine10: number;
  notes: string;
};

function roundSample(n: number): number {
  if (n >= 100_000) return Math.round(n / 1_000) * 1_000;
  if (n >= 10_000) return Math.round(n / 100) * 100;
  if (n >= 1_000) return Math.round(n / 10) * 10;
  return Math.round(n);
}

/**
 * Illustrative CGC/SGC sample anchors derived from the PSA sample 9/10.
 * Round numbers only — not comps, not a feed.
 */
function companySamples(psa9: number, psa10: number): Omit<CompanyGradedValues, "raw"> & {
  grade9: number;
  grade10: number;
} {
  return {
    grade9: psa9,
    grade10: psa10,
    psa9,
    psa10,
    cgc9: roundSample(psa9 * 0.82),
    cgc10: roundSample(psa10 * 0.72),
    cgcPristine10: roundSample(psa10 * 0.9),
    sgc9: roundSample(psa9 * 0.74),
    sgc10: roundSample(psa10 * 0.64),
    sgcPristine10: roundSample(psa10 * 0.82),
  };
}

/**
 * Checked-in SAMPLE price table. Not live market data. Not a licensed feed.
 * Figures are round, illustrative numbers for preview UI and verdict math only.
 * CGC and SGC columns are sample prices labeled the same way as PSA.
 */
export const SAMPLE_CARDS: SampleCard[] = [
  {
    id: "charizard-base-holo",
    name: "Charizard Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 280,
    ...companySamples(420, 3200),
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "blastoise-base-holo",
    name: "Blastoise Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 95,
    ...companySamples(160, 900),
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "venusaur-base-holo",
    name: "Venusaur Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 70,
    ...companySamples(120, 650),
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "umbreon-vmax-alt",
    name: "Umbreon VMAX Alternate Art",
    set: "Evolving Skies",
    year: 2021,
    category: "pokemon",
    raw: 420,
    ...companySamples(480, 1400),
    notes: "Alt-art chase. Sample only.",
  },
  {
    id: "moonbreon-v",
    name: "Umbreon V Alternate Art",
    set: "Evolving Skies",
    year: 2021,
    category: "pokemon",
    raw: 180,
    ...companySamples(210, 520),
    notes: "Alt-art. Sample only.",
  },
  {
    id: "lugia-neo-genesis",
    name: "Lugia Holo",
    set: "Neo Genesis",
    year: 2000,
    category: "pokemon",
    raw: 220,
    ...companySamples(340, 2100),
    notes: "Neo Genesis holo. Sample only.",
  },
  {
    id: "charizard-vmax-shiny",
    name: "Charizard VMAX Shiny",
    set: "Champion's Path",
    year: 2020,
    category: "pokemon",
    raw: 240,
    ...companySamples(280, 750),
    notes: "Shiny vault chase. Sample only.",
  },
  {
    id: "gengar-fossil-holo",
    name: "Gengar Holo",
    set: "Fossil",
    year: 1999,
    category: "pokemon",
    raw: 55,
    ...companySamples(95, 480),
    notes: "Fossil holo. Sample only.",
  },
  {
    id: "jordan-1986-fleer",
    name: "Michael Jordan Rookie",
    set: "Fleer",
    year: 1986,
    category: "sports",
    raw: 4500,
    ...companySamples(12000, 250000),
    notes: "Basketball RC. Sample only. 10 value exceeds preview fee caps.",
  },
  {
    id: "mantle-1952-topps",
    name: "Mickey Mantle",
    set: "Topps",
    year: 1952,
    category: "sports",
    raw: 18000,
    ...companySamples(90000, 12000000),
    notes: "Vintage baseball. Sample only. Far above preview fee caps.",
  },
  {
    id: "lebron-2003-chrome",
    name: "LeBron James Rookie Chrome",
    set: "Topps Chrome",
    year: 2003,
    category: "sports",
    raw: 2200,
    ...companySamples(3800, 28000),
    notes: "Basketball RC chrome. Sample only.",
  },
  {
    id: "luka-2018-prizm-silver",
    name: "Luka Dončić Silver Prizm RC",
    set: "Panini Prizm",
    year: 2018,
    category: "sports",
    raw: 350,
    ...companySamples(420, 1100),
    notes: "Silver parallel RC. Sample only.",
  },
  {
    id: "griffey-1989-ud",
    name: "Ken Griffey Jr. Rookie",
    set: "Upper Deck",
    year: 1989,
    category: "sports",
    raw: 40,
    ...companySamples(85, 450),
    notes: "Baseball RC. Sample only.",
  },
  {
    id: "mahomes-2017-prizm",
    name: "Patrick Mahomes Rookie Prizm",
    set: "Panini Prizm",
    year: 2017,
    category: "sports",
    raw: 180,
    ...companySamples(260, 900),
    notes: "Football RC. Sample only.",
  },
  {
    id: "brady-2000-contenders",
    name: "Tom Brady Contenders Auto RC",
    set: "Playoff Contenders",
    year: 2000,
    category: "sports",
    raw: 8500,
    ...companySamples(14000, 400000),
    notes: "Autograph RC. Sample only. 10 value exceeds preview fee caps.",
  },
];

export const DEFAULT_SAMPLE_CARD_ID = SAMPLE_CARDS[0]!.id;

/** Shown when a scan has no known catalog identity. Never a guessed card name. */
export const UNIDENTIFIED_CARD_NAME = "Unidentified card";

/** Result copy when sample prices cannot be looked up for a specific card id. */
export const NO_SAMPLE_PRICES_LABEL = "No sample prices for this card";

export const PRICECHARTING_FEED_NOTE =
  "PriceCharting/SportsCardsPro expose CGC and SGC grade fields for a future licensed feed. No feed integration and no API keys in this package.";

export function getSampleCard(id: string): SampleCard | undefined {
  return SAMPLE_CARDS.find((card) => card.id === id);
}

export function requireSampleCard(id: string): SampleCard {
  const card = getSampleCard(id);
  if (!card) {
    throw new Error(`Unknown sample card: ${id}`);
  }
  return card;
}

export function hasSamplePrices(cardId: string | null | undefined): boolean {
  return Boolean(cardId && getSampleCard(cardId));
}

export function isUnidentifiedSample(
  values: Pick<SampleValues, "cardId" | "cardName" | "label">,
): boolean {
  return !values.cardId || values.cardName === UNIDENTIFIED_CARD_NAME || values.label === NO_SAMPLE_PRICES_LABEL;
}

/**
 * Catalog identity only. `identification.notes` counts when it is an exact sample
 * card id — never a free-text name match, which would invent a card.
 */
export function identifiedSampleCard(input: {
  cardId?: string | null;
  identification?: { notes?: string; category?: string | null } | null;
}): SampleCard | undefined {
  const id = input.cardId?.trim();
  if (id) {
    const byId = getSampleCard(id);
    if (byId) return byId;
  }
  const notes = input.identification?.notes?.trim();
  if (notes) {
    const byNotes = getSampleCard(notes);
    if (byNotes) return byNotes;
  }
  return undefined;
}

export function unidentifiedSampleValues(): SampleValues {
  return {
    cardId: "",
    cardName: UNIDENTIFIED_CARD_NAME,
    set: "",
    year: 0,
    category: "pokemon",
    raw: 0,
    grade9: 0,
    grade10: 0,
    psa9: 0,
    psa10: 0,
    cgc9: 0,
    cgc10: 0,
    cgcPristine10: 0,
    sgc9: 0,
    sgc10: 0,
    sgcPristine10: 0,
    sample: true,
    label: NO_SAMPLE_PRICES_LABEL,
  };
}

export function scanCardValues(input: {
  cardId?: string | null;
  identification?: { notes?: string; category?: string | null } | null;
}): SampleValues {
  const card = identifiedSampleCard(input);
  return card ? sampleValuesFor(card) : unidentifiedSampleValues();
}

export function gradingCardInput(card: SampleCard | undefined): {
  cardName: string;
  cardCategory: string | null;
} {
  if (!card) {
    return { cardName: UNIDENTIFIED_CARD_NAME, cardCategory: null };
  }
  return {
    cardName: `${card.year} ${card.set} ${card.name}`,
    cardCategory: card.category,
  };
}

export type SampleValues = {
  cardId: string;
  cardName: string;
  set: string;
  year: number;
  category: CardCategory;
  raw: number;
  grade9: number;
  grade10: number;
  psa9: number;
  psa10: number;
  cgc9: number;
  cgc10: number;
  cgcPristine10: number;
  sgc9: number;
  sgc10: number;
  sgcPristine10: number;
  sample: true;
  label: typeof SAMPLE_PRICES_LABEL | typeof NO_SAMPLE_PRICES_LABEL;
};

export function sampleValuesFor(card: SampleCard): SampleValues {
  return {
    cardId: card.id,
    cardName: card.name,
    set: card.set,
    year: card.year,
    category: card.category,
    raw: card.raw,
    grade9: card.grade9,
    grade10: card.grade10,
    psa9: card.psa9,
    psa10: card.psa10,
    cgc9: card.cgc9,
    cgc10: card.cgc10,
    cgcPristine10: card.cgcPristine10,
    sgc9: card.sgc9,
    sgc10: card.sgc10,
    sgcPristine10: card.sgcPristine10,
    sample: true,
    label: SAMPLE_PRICES_LABEL,
  };
}

/** 9/10 chips for the existing result layout. PSA labels unchanged when grader is PSA. */
export function displayValuesFor(
  values: Pick<SampleValues, "raw" | "grade9" | "grade10" | "cgc9" | "cgc10" | "sgc9" | "sgc10">,
  grader: GraderId = DEFAULT_GRADER,
): { raw: number; nine: number; ten: number; nineLabel: string; tenLabel: string } {
  if (grader === "CGC") {
    return { raw: values.raw, nine: values.cgc9, ten: values.cgc10, nineLabel: "CGC 9", tenLabel: "CGC 10" };
  }
  if (grader === "SGC") {
    return { raw: values.raw, nine: values.sgc9, ten: values.sgc10, nineLabel: "SGC 9", tenLabel: "SGC 10" };
  }
  return { raw: values.raw, nine: values.grade9, ten: values.grade10, nineLabel: "PSA 9", tenLabel: "PSA 10" };
}
