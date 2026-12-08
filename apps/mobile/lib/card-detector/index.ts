export {
  LIVE_CARD_DETECTOR_ENV_KEY,
  isFlagValueOff,
  isFlagValueOn,
  isLiveCardDetectorEnabled,
} from "./feature-flag";
export {
  CAPTURE_AUTO_EXTRA_MS,
  CAPTURE_CONFIDENCE_MIN,
  CAPTURE_HEIGHT_MIN,
  CAPTURE_MARGIN_MIN,
  CAPTURE_STABLE_MS,
  GUIDANCE_SEARCH_MS,
  MANUAL_FALLBACK_MS,
  isCaptureEligible,
  isCaptureGeometryReady,
  isHeightInCaptureBand,
  isMarginInCaptureBand,
  isShutterEnabled,
} from "./capture-policy";
export {
  CARD_ASPECT,
  CARD_MM,
  HOLDER_AREA_RATIO_MIN,
  LIVE_ASPECT_ERROR_PCT_MAX,
  PORTRAIT_FRAME,
  PORTRAIT_FRAME_ASPECT,
  SLAB_ASPECT,
  allQuads,
  aspectErrorPct,
  bestCardObservation,
  clampQuad,
  dist,
  holderSuspected,
  maxCornerDelta,
  meetsMinPhotoSize,
  minFrameMargin,
  orderCorners,
  point,
  portraitCardNormalizedSize,
  quadArea,
  quadAspect,
  quadContains,
  quadHeightFraction,
  validateQuad,
} from "./quad";
export {
  PORTRAIT_VIDEO_CONNECTION_ORIENTATION,
  PORTRAIT_VISION_IMAGE_ORIENTATION,
  rotateNormalized90Cw,
  visionPointToPreview,
} from "./preview-mapping";
export {
  DEFAULT_STABILITY,
  QuadStabilityTracker,
  shouldAutoCapture,
} from "./stability";
export {
  GUIDANCE_COPY,
  LEAVE_MARGIN,
  MOVE_CLOSER_AREA,
  guidanceForDetection,
  guidanceFromAvailability,
} from "./guidance";
export { parseObservationEvent, processLiveFrame } from "./process";
export { captureHintFromDetection, serializeCaptureHint } from "./capture-hint";
export { resolveCardDetectorAvailability, availabilityFromEnv } from "./availability";
export type {
  CaptureGuidance,
  CaptureGuidanceId,
  CaptureHint,
  CardCaptureResult,
  CardDetection,
  CardDetectorAvailability,
  CardDetectorNativeModule,
  CardDetectorUnavailableReason,
  CardQuad,
  NormalizedPoint,
  RawDetectorObservation,
} from "./types";
