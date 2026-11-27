import { SAMPLE_PRICES_LABEL } from "./constants";

export type CardCategory = "pokemon" | "sports";

export type SampleCard = {
  id: string;
  name: string;
  set: string;
  year: number;
  category: CardCategory;
  /** Illustrative ungraded / raw value in USD. */
  raw: number;
  /** Illustrative value often associated with a 9 on the 1–10 scale. */
  grade9: number;
  /** Illustrative value often associated with a 10 on the 1–10 scale. */
  grade10: number;
  notes: string;
};

/**
 * Checked-in SAMPLE price table. Not live market data. Not a licensed feed.
 * Figures are round, illustrative numbers for preview UI and verdict math only.
 */
export const SAMPLE_CARDS: SampleCard[] = [
  {
    id: "charizard-base-holo",
    name: "Charizard Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 280,
    grade9: 420,
    grade10: 3200,
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "blastoise-base-holo",
    name: "Blastoise Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 95,
    grade9: 160,
    grade10: 900,
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "venusaur-base-holo",
    name: "Venusaur Holo",
    set: "Base Set",
    year: 1999,
    category: "pokemon",
    raw: 70,
    grade9: 120,
    grade10: 650,
    notes: "Unlimited Base Set holo. Sample only.",
  },
  {
    id: "umbreon-vmax-alt",
    name: "Umbreon VMAX Alternate Art",
    set: "Evolving Skies",
    year: 2021,
    category: "pokemon",
    raw: 420,
    grade9: 480,
    grade10: 1400,
    notes: "Alt-art chase. Sample only.",
  },
  {
    id: "moonbreon-v",
    name: "Umbreon V Alternate Art",
    set: "Evolving Skies",
    year: 2021,
    category: "pokemon",
    raw: 180,
    grade9: 210,
    grade10: 520,
    notes: "Alt-art. Sample only.",
  },
  {
    id: "lugia-neo-genesis",
    name: "Lugia Holo",
    set: "Neo Genesis",
    year: 2000,
    category: "pokemon",
    raw: 220,
    grade9: 340,
    grade10: 2100,
    notes: "Neo Genesis holo. Sample only.",
  },
  {
    id: "charizard-vmax-shiny",
    name: "Charizard VMAX Shiny",
    set: "Champion's Path",
    year: 2020,
    category: "pokemon",
    raw: 240,
    grade9: 280,
    grade10: 750,
    notes: "Shiny vault chase. Sample only.",
  },
  {
    id: "gengar-fossil-holo",
    name: "Gengar Holo",
    set: "Fossil",
    year: 1999,
    category: "pokemon",
    raw: 55,
    grade9: 95,
    grade10: 480,
    notes: "Fossil holo. Sample only.",
  },
  {
    id: "jordan-1986-fleer",
    name: "Michael Jordan Rookie",
    set: "Fleer",
    year: 1986,
    category: "sports",
    raw: 4500,
    grade9: 12000,
    grade10: 250000,
    notes: "Basketball RC. Sample only. 10 value exceeds preview fee caps.",
  },
  {
    id: "mantle-1952-topps",
    name: "Mickey Mantle",
    set: "Topps",
    year: 1952,
    category: "sports",
    raw: 18000,
    grade9: 90000,
    grade10: 12000000,
    notes: "Vintage baseball. Sample only. Far above preview fee caps.",
  },
  {
    id: "lebron-2003-chrome",
    name: "LeBron James Rookie Chrome",
    set: "Topps Chrome",
    year: 2003,
    category: "sports",
    raw: 2200,
    grade9: 3800,
    grade10: 28000,
    notes: "Basketball RC chrome. Sample only.",
  },
  {
    id: "luka-2018-prizm-silver",
    name: "Luka Dončić Silver Prizm RC",
    set: "Panini Prizm",
    year: 2018,
    category: "sports",
    raw: 350,
    grade9: 420,
    grade10: 1100,
    notes: "Silver parallel RC. Sample only.",
  },
  {
    id: "griffey-1989-ud",
    name: "Ken Griffey Jr. Rookie",
    set: "Upper Deck",
    year: 1989,
    category: "sports",
    raw: 40,
    grade9: 85,
    grade10: 450,
    notes: "Baseball RC. Sample only.",
  },
  {
    id: "mahomes-2017-prizm",
    name: "Patrick Mahomes Rookie Prizm",
    set: "Panini Prizm",
    year: 2017,
    category: "sports",
    raw: 180,
    grade9: 260,
    grade10: 900,
    notes: "Football RC. Sample only.",
  },
  {
    id: "brady-2000-contenders",
    name: "Tom Brady Contenders Auto RC",
    set: "Playoff Contenders",
    year: 2000,
    category: "sports",
    raw: 8500,
    grade9: 14000,
    grade10: 400000,
    notes: "Autograph RC. Sample only. 10 value exceeds preview fee caps.",
  },
];

export const DEFAULT_SAMPLE_CARD_ID = SAMPLE_CARDS[0]!.id;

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

export type SampleValues = {
  cardId: string;
  cardName: string;
  set: string;
  year: number;
  category: CardCategory;
  raw: number;
  grade9: number;
  grade10: number;
  sample: true;
  label: typeof SAMPLE_PRICES_LABEL;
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
    sample: true,
    label: SAMPLE_PRICES_LABEL,
  };
}
