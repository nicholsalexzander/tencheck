/** Shared synthetic cards for the card-vision test files (split to stay under Vitest's 60 s worker RPC limit). */
import { RULES_ENGINE, defaultFindings, type PhotoQualityImage } from "@tencheck/shared";
import { syntheticCardPng } from "./synthetic";

export const CARD_MM = { w: 63.5, h: 88.9 };
export const CARD_H = 1760;
export const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);

export function roundedCard(opts: { rotateDeg?: number; keystonePct?: number; occlude?: { edge: "left" | "right" | "top" | "bottom"; depthPx: number; spanFrac?: number }; margin?: number }) {
  const margin = opts.margin ?? 240;
  return syntheticCardPng({
    width: CARD_W + margin * 2,
    height: CARD_H + margin * 2,
    margin,
    left: 55,
    right: 45,
    cornerRadiusMm: 3.175,
    rotateDeg: opts.rotateDeg,
    keystonePct: opts.keystonePct,
    occlude: opts.occlude,
  });
}

/** Photo-quality retake reasons only — complete findings otherwise so missing_finding cannot fire. */
export function photoRetakeReasons(photo: PhotoQualityImage): string[] {
  return RULES_ENGINE.retakeReasons(
    defaultFindings({
      photo_quality: [
        { ...photo, face: "front" },
        { ...photo, face: "back" },
      ],
    }),
  );
}

