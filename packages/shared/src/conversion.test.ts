import { describe, expect, it } from "vitest";
import { FREE_TO_PAID_WINDOW_DAYS } from "./constants";
import { convertedWithinWindow, previewConversion } from "./conversion";

describe("preview free-to-paid conversion", () => {
  it("uses a 35-day window from first scan_started", () => {
    expect(FREE_TO_PAID_WINDOW_DAYS).toBe(35);
    const start = "2026-11-01T12:00:00.000Z";
    expect(convertedWithinWindow(start, "2026-11-20T12:00:00.000Z")).toBe(true);
    expect(convertedWithinWindow(start, "2026-12-05T12:00:00.000Z")).toBe(true);
    expect(convertedWithinWindow(start, "2026-12-06T12:00:00.000Z")).toBe(false);
    expect(convertedWithinWindow(start, "2026-10-31T12:00:00.000Z")).toBe(false);
    expect(convertedWithinWindow(start, null)).toBe(false);
  });

  it("counts unique users from first scan_started to sandbox_purchase_completed", () => {
    const result = previewConversion(
      [
        { event_name: "scan_started", user_id: "a", ts: "2026-11-01T00:00:00.000Z" },
        { event_name: "scan_started", user_id: "a", ts: "2026-11-02T00:00:00.000Z" },
        { event_name: "sandbox_purchase_completed", user_id: "a", ts: "2026-11-10T00:00:00.000Z" },
        { event_name: "scan_started", user_id: "b", ts: "2026-11-01T00:00:00.000Z" },
        { event_name: "sandbox_purchase_completed", user_id: "c", ts: "2026-11-10T00:00:00.000Z" },
      ],
      new Date("2026-11-15T00:00:00.000Z"),
    );
    expect(result.cohort_users).toBe(2);
    expect(result.converted_users).toBe(1);
    expect(result.rate).toBe(0.5);
  });
});
