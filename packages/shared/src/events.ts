export const ANALYTICS_EVENTS = [
  "scan_started",
  "scan_completed",
  "verdict_shown",
  "share_card_created",
  "share_card_shared",
  "paywall_viewed",
  "sandbox_purchase_completed",
  "feedback_submitted",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

export type AnalyticsEventBase = {
  name: AnalyticsEventName;
  user_id: string;
  scan_id: string | null;
  timestamp: string;
  props: Record<string, unknown>;
};

/** Extra props required on scan_completed. */
export type ScanCompletedProps = {
  model_version: string;
  cost_usd: number;
  grade_low: number | null;
  grade_high: number | null;
  confidence: number | null;
  reshoot_required: boolean;
  grader?: string;
  prompt_tokens?: number;
  completion_tokens?: number;
};

/** Extra props required on sandbox_purchase_completed. */
export type SandboxPurchaseCompletedProps = {
  plan: "monthly" | "annual";
  /** Always true for the mock paywall so preview conversions cannot be mistaken for real receipts. */
  mock: true;
};

export type FeedbackSubmittedProps = {
  category: "bug" | "feature" | "billing" | "other" | null;
  app_version: string;
};

export function isAnalyticsEventName(value: string): value is AnalyticsEventName {
  return (ANALYTICS_EVENTS as readonly string[]).includes(value);
}
