import type { CaptureMetaFace, Entitlement, GradeEstimate, GraderId, SampleValues, VerdictMath } from "@tencheck/shared";

export type ScanPayload = {
  id: string;
  created_at: string;
  preview: boolean;
  front_uri: string | null;
  back_uri: string | null;
  grader: GraderId;
  grader_defaulted?: boolean;
  grader_source?: "request" | "user_default" | "legacy_default_psa";
  grader_label?: string;
  grade: { low: number | null; high: number | null; confidence: number | null; unavailable?: boolean; preview?: boolean };
  grade_labels: { low: string; high: string };
  limiting_factor: GradeEstimate["limiting_attribute"];
  photo_quality: string[];
  model_version: string;
  cost_usd: number;
  estimate: GradeEstimate;
  card: SampleValues;
  verdict: VerdictMath;
  share_image_url: string;
  disclaimer: string;
  sample_prices_label: string;
  validation?: "validated" | "unvalidated";
  official_graded_sample_count?: number;
  entitlement: Entitlement;
  sample_grade?: boolean;
  /** Optional so TestFlight build 9 keeps parsing. Gemini model id, if Gemini ran. */
  grading_model?: string | null;
  /** Optional. True when the grade came from the fallback model. */
  graded_by_backup?: boolean;
};

export type ScanDraft = {
  /** Client id for this pair of photos so remounts can share one in-flight upload. */
  id?: string;
  /** Known sample catalog id when the client already identified the card. */
  cardId?: string;
  frontUri: string;
  backUri: string | null;
  frontWidth?: number;
  frontHeight?: number;
  backWidth?: number;
  backHeight?: number;
  pictureSize?: string;
  availablePictureSizes?: string[];
  /** Per-face capture telemetry (zoom, lock, framing). Not a crop hint. */
  captureMetaFront?: CaptureMetaFace;
  captureMetaBack?: CaptureMetaFace;
  /** Per-scan override. When omitted, the persisted default grader is used. */
  grader?: GraderId;
  /** Set after a successful submit so a remount does not upload again. */
  submitted?: boolean;
};

export type StoredEvent = {
  event_name: string;
  user_id: string;
  scan_id: string | null;
  ts: string;
  props: Record<string, unknown>;
};

export type StoredFeedback = {
  id: string;
  message: string;
  category: string | null;
  scan_id: string | null;
  app_version: string;
  platform: string;
  ts: string;
};

export type LocalPlan = "free" | "monthly" | "annual";
