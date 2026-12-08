import {
  CAPTURE_HEIGHT_MIN,
  CAPTURE_MARGIN_MAX,
  CAPTURE_MARGIN_MIN,
  GUIDANCE_SEARCH_MS,
} from "./capture-policy";
import { minFrameMargin, quadHeightFraction } from "./quad";
import type { CaptureGuidance, CardDetection, CardDetectorAvailability } from "./types";

/** @deprecated Use CAPTURE_HEIGHT_MIN — kept as an alias for existing imports. */
export const MOVE_CLOSER_AREA = 0.18;
/** @deprecated Use CAPTURE_MARGIN_MIN — kept as an alias for existing imports. */
export const LEAVE_MARGIN = CAPTURE_MARGIN_MIN;

export const GUIDANCE_COPY: Record<CaptureGuidance["id"], string> = {
  searching: "Point the camera at the card",
  cant_see_edges: "Can't see the card edges. Try a darker plain surface.",
  move_closer: "Move closer",
  move_back: "Move back a little",
  leave_margin: "Move back a little",
  hold_steady: "Hold steady",
  remove_holder: "Take the card out of the holder",
  ready: "Card found",
  unavailable: "Live detection isn't available on this device",
  flag_off: "Live detection is off",
};

export function guidanceFromAvailability(availability: CardDetectorAvailability): CaptureGuidance | null {
  if (availability.available) return null;
  if (availability.reason === "feature_flag_off") {
    return { id: "flag_off", message: GUIDANCE_COPY.flag_off };
  }
  return { id: "unavailable", message: GUIDANCE_COPY.unavailable };
}

export function guidanceForDetection(
  detection: CardDetection | null,
  opts?: { searchingMs?: number },
): CaptureGuidance {
  if (!detection) {
    if ((opts?.searchingMs ?? 0) >= GUIDANCE_SEARCH_MS) {
      return { id: "cant_see_edges", message: GUIDANCE_COPY.cant_see_edges };
    }
    return { id: "searching", message: GUIDANCE_COPY.searching };
  }
  if (detection.holderSuspected) {
    return { id: "remove_holder", message: GUIDANCE_COPY.remove_holder };
  }
  const margin = minFrameMargin(detection.corners);
  const height = quadHeightFraction(detection.corners);
  if (margin < CAPTURE_MARGIN_MIN) {
    return { id: "move_back", message: GUIDANCE_COPY.move_back };
  }
  if (height < CAPTURE_HEIGHT_MIN || margin > CAPTURE_MARGIN_MAX) {
    return { id: "move_closer", message: GUIDANCE_COPY.move_closer };
  }
  if (!detection.stable) return { id: "hold_steady", message: GUIDANCE_COPY.hold_steady };
  return { id: "ready", message: GUIDANCE_COPY.ready };
}
