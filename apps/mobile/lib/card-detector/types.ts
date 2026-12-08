/**
 * Live card detector contract.
 *
 * iOS (this PR) and Android (parallel work) must both satisfy this file.
 * Keep native modules and JS wrappers aligned with these types — do not fork
 * a second shape for Android.
 *
 * Coordinate space
 * ----------------
 * Every corner is normalized to the FULL IMAGE (the uncropped 4:3 camera
 * frame / captured photo), not a crop, not the on-screen guide, not a
 * deskewed warp. Origin is the top-left of that image; +x is right; +y is
 * down. Values are in [0, 1]. `x: 0.5, y: 0.5` is the image center.
 *
 * iOS preview uses `resizeAspect` in a 3:4 view matching the photo, so the
 * overlay maps 1:1 to that full image. Aspect checks convert these 0–1 points
 * into pixel space of that 3:4 frame before comparing to a 63.5×88.9 card.
 * A capture hint is the last live outline in the same 0–1 space. It is
 * approximate if video and still crops ever diverge; the server must still
 * find edges itself.
 *
 * Capture / upload invariant
 * --------------------------
 * Detection never replaces the photo. The app must still upload the original
 * full-resolution JPEG (iPhone Photo size, at least 1800×2400), uncropped and
 * un-deskewed. `corners` may travel only as optional metadata / a hint. The
 * server finds edges itself; the grade must come only from server-measured data.
 *
 * Availability
 * ------------
 * If the native module is missing, JS must report
 * `{ available: false, reason: "unavailable" }` and not throw.
 * The feature flag defaults ON (app config `extra.liveCardDetector`). Set
 * `EXPO_PUBLIC_LIVE_CARD_DETECTOR=0` to turn it off; reason is then
 * `"feature_flag_off"`.
 */

/** One corner in full-image normalized coordinates. */
export type NormalizedPoint = {
  /** 0 = left edge, 1 = right edge of the full image. */
  x: number;
  /** 0 = top edge, 1 = bottom edge of the full image. */
  y: number;
};

/**
 * Four corners of a quadrilateral, clockwise from the visual top-left of the
 * card (not the image). Portrait and landscape cards both use this order.
 */
export type CardQuad = {
  topLeft: NormalizedPoint;
  topRight: NormalizedPoint;
  bottomRight: NormalizedPoint;
  bottomLeft: NormalizedPoint;
};

/**
 * One rectangle from the native detector, before JS card-aspect / stability
 * filtering. Native code should not crop or warp pixels to produce this.
 */
export type RawDetectorObservation = {
  corners: CardQuad;
  /** Detector confidence in [0, 1]. */
  confidence: number;
};

/**
 * JS-facing detection after aspect filter, holder heuristic, and stability.
 * This is what the camera overlay and auto-capture consume.
 */
export type CardDetection = {
  /** Best card-like quadrilateral in full-image coordinates. */
  corners: CardQuad;
  /** Detector confidence in [0, 1], copied from the chosen observation. */
  confidence: number;
  /** True when the outline has stayed put long enough to auto-capture. */
  stable: boolean;
  /**
   * True when the outline looks like a slab, toploader, or framed holder
   * rather than a loose card. Capture UI should tell the user to take the
   * card out. Never used as a grade or a server precheck.
   */
  holderSuspected: boolean;
};

/**
 * Optional hint that may be attached to a capture for a future upload field.
 * Never a substitute for the JPEG; never a grade outline.
 */
export type CaptureHint = {
  version: 1;
  corners: CardQuad;
  confidence: number;
  holderSuspected: boolean;
  stable: boolean;
};

export type CardDetectorUnavailableReason =
  | "feature_flag_off"
  | "unsupported_platform"
  | "unavailable";

/**
 * Runtime availability. Android with no detector implementation must use
 * `{ available: false, reason: "unavailable" }` rather than throwing.
 */
export type CardDetectorAvailability =
  | { available: true; platform: "ios" | "android" }
  | { available: false; platform: string; reason: CardDetectorUnavailableReason };

/**
 * Result of a shutter press or auto-capture.
 *
 * `uri` is the FULL uncropped, un-deskewed original still. `detection` /
 * `hint` are optional and must not be used to crop or warp `uri`.
 */
export type CardCaptureResult = {
  uri: string;
  width: number;
  height: number;
  detection?: CardDetection;
  hint?: CaptureHint;
};

export type CaptureGuidanceId =
  | "searching"
  | "cant_see_edges"
  | "move_closer"
  | "move_back"
  | "leave_margin"
  | "hold_steady"
  | "remove_holder"
  | "ready"
  | "unavailable"
  | "flag_off";

export type CaptureGuidance = {
  id: CaptureGuidanceId;
  /** Short on-camera line. */
  message: string;
};

/**
 * Native modules (iOS Vision, future Android) should expose this surface.
 * JS applies the feature flag on top of `getAvailability()`.
 */
export type CardDetectorNativeModule = {
  getAvailability(): CardDetectorAvailability | { available: boolean; platform: string; reason?: string };
};
