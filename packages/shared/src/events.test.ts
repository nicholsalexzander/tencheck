import { describe, expect, it } from "vitest";
import {
  ANALYTICS_EVENTS,
  isAnalyticsEventName,
  type SandboxPurchaseCompletedProps,
  type ScanCompletedProps,
} from "./events";

describe("analytics events", () => {
  it("exports the exact locked event names", () => {
    expect([...ANALYTICS_EVENTS]).toEqual([
      "scan_started",
      "scan_completed",
      "verdict_shown",
      "share_card_created",
      "share_card_shared",
      "paywall_viewed",
      "sandbox_purchase_completed",
      "feedback_submitted",
    ]);
  });

  it("type-checks scan_completed required props", () => {
    const props: ScanCompletedProps = {
      model_version: "tencheck-stub-v0",
      cost_usd: 0,
      grade_low: 8,
      grade_high: 9,
      confidence: 0.78,
      reshoot_required: false,
    };
    expect(props.cost_usd).toBe(0);
    expect(isAnalyticsEventName("scan_completed")).toBe(true);
  });

  it("requires mock: true and a plan on sandbox_purchase_completed", () => {
    const props: SandboxPurchaseCompletedProps = { plan: "monthly", mock: true };
    expect(props.mock).toBe(true);
    expect(props.plan).toBe("monthly");
    expect(isAnalyticsEventName("not_an_event")).toBe(false);
    expect(isAnalyticsEventName("feedback_submitted")).toBe(true);
  });
});
