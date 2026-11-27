import { describe, expect, it } from "vitest";
import { FREE_SCAN_LIMIT } from "./constants";
import { computeEntitlement, remainingFreeScans } from "./entitlement";

describe("free-scan counter", () => {
  it("starts at 3 remaining and blocks the 4th scan", () => {
    expect(remainingFreeScans(0, false)).toBe(3);
    expect(remainingFreeScans(2, false)).toBe(1);
    expect(remainingFreeScans(3, false)).toBe(0);
    expect(remainingFreeScans(5, false)).toBe(0);

    const first = computeEntitlement({ completedScanCount: 0, plan: "free" });
    expect(first.canScan).toBe(true);
    expect(first.scansRemaining).toBe(FREE_SCAN_LIMIT);

    const wall = computeEntitlement({ completedScanCount: 3, plan: "free" });
    expect(wall.canScan).toBe(false);
    expect(wall.paid).toBe(false);
    expect(wall.scansRemaining).toBe(0);
  });

  it("does not consume the free wall once a paid plan is active", () => {
    const paid = computeEntitlement({
      completedScanCount: 99,
      plan: "monthly",
      planExpiresAt: new Date(Date.now() + 86400000),
    });
    expect(paid.canScan).toBe(true);
    expect(paid.paid).toBe(true);
    expect(remainingFreeScans(99, true)).toBe(Number.POSITIVE_INFINITY);
  });

  it("treats an expired plan as free", () => {
    const expired = computeEntitlement({
      completedScanCount: 3,
      plan: "annual",
      planExpiresAt: new Date("2020-01-01T00:00:00Z"),
      now: new Date("2026-11-27T00:00:00Z"),
    });
    expect(expired.paid).toBe(false);
    expect(expired.plan).toBe("free");
    expect(expired.canScan).toBe(false);
  });
});
