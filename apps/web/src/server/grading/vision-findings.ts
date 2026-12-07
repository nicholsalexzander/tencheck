import { defaultFindings, type AxisFinding, type FindingsPrecheck, type GradeFindings, type PhotoQualityImage } from "@tencheck/shared";
import type { CardVisionOk } from "./cv/card-vision";

function axisFinding(axis: { larger_percent: number | null; confidence: number }, longSide: number): AxisFinding {
  if (axis.larger_percent == null) {
    return { value: null, confidence: 0, uncertainty_points: 99 };
  }
  return {
    value: axis.larger_percent,
    confidence: axis.confidence,
    uncertainty_points: Math.max(0.5, 100 / Math.max(longSide, 1)),
  };
}

export function findingsCategory(cat: string | null | undefined): "sports" | "non_sports" | "tcg" {
  const c = (cat ?? "").toLowerCase();
  if (c === "tcg" || c === "pokemon" || c.includes("pokémon") || c.includes("pokemon")) return "tcg";
  if (c === "non_sports" || c === "non-sports") return "non_sports";
  return "sports";
}

function emptyAxis(): AxisFinding {
  return { value: null, confidence: 0, uncertainty_points: 99 };
}

/**
 * CV-only findings. Corners/edges/surface/cut/flags wait for Gemini; nothing is seeded as clean.
 * is_trading_card is omitted (missing → not_a_card). precheck is CV-only and is never
 * defaulted to a passing block; omit it only when measurements were uncomputable.
 */
export function findingsFromVision(
  front: CardVisionOk,
  back: CardVisionOk | null,
  cardCategory: string | null = null,
  precheck?: FindingsPrecheck,
): GradeFindings {
  const long = Math.max(front.photo.card_long_side_px, back?.photo.card_long_side_px ?? 0);
  const photos: PhotoQualityImage[] = [front.photo];
  if (back) photos.push(back.photo);
  return {
    centering: {
      front_lr: axisFinding(front.centering.lr, long),
      front_tb: axisFinding(front.centering.tb, long),
      back_lr: back ? axisFinding(back.centering.lr, long) : emptyAxis(),
      back_tb: back ? axisFinding(back.centering.tb, long) : emptyAxis(),
    },
    corners: [],
    edges: [],
    surface: [],
    surface_scan_confidence: { front: 0, back: 0 },
    flags: {
      holder_present: false,
      multiple_cards_or_slab: false,
      card_category: findingsCategory(cardCategory),
      alteration_suspected: { value: false, confidence: 0 },
    },
    photo_quality: photos,
    ...(precheck ? { precheck } : {}),
  };
}

export function emptyVisionFindings(
  photos: PhotoQualityImage[],
  cardCategory: string | null,
  precheck?: FindingsPrecheck,
): GradeFindings {
  return {
    centering: {
      front_lr: emptyAxis(),
      front_tb: emptyAxis(),
      back_lr: emptyAxis(),
      back_tb: emptyAxis(),
    },
    corners: [],
    edges: [],
    surface: [],
    surface_scan_confidence: { front: 0, back: 0 },
    flags: {
      holder_present: false,
      multiple_cards_or_slab: false,
      card_category: findingsCategory(cardCategory),
      alteration_suspected: { value: false, confidence: 0 },
    },
    photo_quality: photos,
    ...(precheck ? { precheck } : {}),
  };
}

/**
 * When cheap CV photo-quality retakes already fail, skip Gemini. Seed the Gemini-gated
 * fields so the engine still evaluates photo-quality (same reason codes as a clean
 * Gemini response on the same photos). Does not invent defect grades.
 */
export function findingsForCheapCvSkip(cv: GradeFindings): GradeFindings {
  const seed = defaultFindings();
  return {
    ...cv,
    is_trading_card: seed.is_trading_card,
    centering: {
      ...cv.centering,
      design_borderless: { value: false, confidence: 0.95 },
    },
    corners: seed.corners,
    edges: seed.edges,
    surface: seed.surface,
    surface_scan_confidence: seed.surface_scan_confidence,
    cut: seed.cut,
    flags: {
      ...cv.flags,
      holder_present: false,
      multiple_cards_or_slab: false,
      alteration_suspected: seed.flags.alteration_suspected,
    },
  };
}
