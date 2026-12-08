/**
 * Production CV pre-check measurements. Formulas match precheck_reference.py
 * / grade-rules.json `cv_prechecks`. No ML.
 */
import {
  FAIL_CLOSED_PRECHECK,
  type FindingsPrecheck,
  type PrecheckCardLike,
  type PrecheckHolderPlastic,
  type PrecheckScreenMoire,
  type QuadSource,
} from "@tencheck/shared";
import type { Raster } from "./image";
import {
  measureCardLike,
  measureHolderPlastic,
  measureScreenMoire,
  rgbFromRaster,
  type QuadPoint,
} from "./precheck-reference";

type Point = { x: number; y: number };

export type CardBBox = { minX: number; minY: number; maxX: number; maxY: number };

function quadPoints(quad: [Point, Point, Point, Point] | Point[]): QuadPoint[] {
  return quad.map((p) => [p.x, p.y] as QuadPoint);
}

export function measureFindingsPrecheck(input: {
  cardRegion: Raster | null;
  source: Raster | null;
  quad: [Point, Point, Point, Point] | Point[] | null;
  quadWidth: number | null;
  quadHeight: number | null;
  quadDetected: boolean;
  quadSource?: QuadSource;
  /** Fallback outlines: also score the source photo so a screenshot crop still vetoes. */
  screenSource?: boolean;
}): FindingsPrecheck {
  const region = input.cardRegion ? rgbFromRaster(input.cardRegion) : null;
  const photo = input.source ? rgbFromRaster(input.source) : null;
  const card_like: PrecheckCardLike = measureCardLike(
    region,
    input.quadWidth,
    input.quadHeight,
    input.quadDetected,
  );
  if (input.quadSource) card_like.quad_source = input.quadSource;
  let screen_moire: PrecheckScreenMoire = measureScreenMoire(region);
  if (input.screenSource && photo) {
    const src = measureScreenMoire(photo);
    if (src.grid_score > screen_moire.grid_score) screen_moire = src;
  }
  const holder_plastic: PrecheckHolderPlastic = measureHolderPlastic(
    photo,
    input.quad && input.quadDetected ? quadPoints(input.quad) : null,
  );
  return { card_like, screen_moire, holder_plastic };
}

export function failClosedPrecheck(): FindingsPrecheck {
  return structuredClone(FAIL_CLOSED_PRECHECK);
}
