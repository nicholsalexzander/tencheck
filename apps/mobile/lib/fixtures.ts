import { PREVIEW_GRADE_LABEL } from "@tencheck/shared";
import { demoRecentScans, demoScan, demoScanById, DEMO_SCAN_ID } from "./demo-scans";

export const SAMPLE_CARD = require("../assets/sample-card.png") as number;
export const SAMPLE_CARD_BACK = require("../assets/sample-card-back.png") as number;
export const TIDE_SERPENT_CARD = require("../assets/tide-serpent.png") as number;
export const SILVER_ROOKIE_CARD = require("../assets/silver-rookie.png") as number;

/** Distinct original placeholder art per demo card. Never reuse Ember Drake. */
export function artForCardName(name: string): number {
  const n = name.toLowerCase();
  if (n.includes("tide serpent")) return TIDE_SERPENT_CARD;
  if (n.includes("silver rookie") || n.includes("rivera")) return SILVER_ROOKIE_CARD;
  if (n.includes("lynx")) return TIDE_SERPENT_CARD;
  return SAMPLE_CARD;
}

export { DEMO_SCAN_ID, PREVIEW_GRADE_LABEL, demoRecentScans, demoScan, demoScanById };
