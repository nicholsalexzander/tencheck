import { minFrameMargin, quadArea } from "./quad";
import type { CaptureGuidance, CardDetection, CardDetectorAvailability } from "./types";

/** Below this normalized area the UI asks the user to move closer. */
export const MOVE_CLOSER_AREA = 0.18;
/** Tightest corner-to-frame gap before we ask for a little space around the card. */
export const LEAVE_MARGIN = 0.03;

export const GUIDANCE_COPY: Record<CaptureGuidance["id"], string> = {
  searching: "Point the camera at the card",
  move_closer: "Move closer",
  leave_margin: "Leave a little space around the card",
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

export function guidanceForDetection(detection: CardDetection | null): CaptureGuidance {
  if (!detection) return { id: "searching", message: GUIDANCE_COPY.searching };
  if (detection.holderSuspected) {
    return { id: "remove_holder", message: GUIDANCE_COPY.remove_holder };
  }
  const area = quadArea(detection.corners);
  if (area < MOVE_CLOSER_AREA) {
    return { id: "move_closer", message: GUIDANCE_COPY.move_closer };
  }
  if (minFrameMargin(detection.corners) < LEAVE_MARGIN) {
    return { id: "leave_margin", message: GUIDANCE_COPY.leave_margin };
  }
  if (!detection.stable) return { id: "hold_steady", message: GUIDANCE_COPY.hold_steady };
  return { id: "ready", message: GUIDANCE_COPY.ready };
}
