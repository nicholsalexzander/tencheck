import { describe, expect, it } from "vitest";
import { displayEntitlement, SHOT_COMPLETED_SCANS, shotEntitlement } from "./entitlement-view";
import { freeScansCopy, paywallHeadline, remainingLabel } from "./ids";

describe("shot entitlement source of truth", () => {
  it("seeds one completed scan so Home and Settings both show 2 of 3", () => {
    expect(SHOT_COMPLETED_SCANS).toBe(1);
    const e = shotEntitlement();
    expect(e.scansRemaining).toBe(2);
    expect(e.scansUsed).toBe(1);
    expect(freeScansCopy(e.scansRemaining, e.paid)).toBe("2 of 3 free scans left");
    expect(remainingLabel(e.scansRemaining, e.paid)).toBe(freeScansCopy(e.scansRemaining, e.paid));
    expect(paywallHeadline(e.scansRemaining, e.paid)).toBe(freeScansCopy(e.scansRemaining, e.paid));
  });

  it("saves the spent paywall line for zero remaining scans", () => {
    const e = shotEntitlement(3);
    expect(e.scansRemaining).toBe(0);
    expect(paywallHeadline(e.scansRemaining, e.paid)).toBe("You've used your 3 free scans");
  });

  it("uses zero completed scans for empty-state shots", () => {
    const e = displayEntitlement({ shot: true, empty: true });
    expect(e?.scansRemaining).toBe(3);
    expect(freeScansCopy(e!.scansRemaining, e!.paid)).toBe("3 of 3 free scans left");
    expect(paywallHeadline(e!.scansRemaining, e!.paid)).toBe(freeScansCopy(e!.scansRemaining, e!.paid));
  });

  it("returns null outside shot mode so live getEntitlement is used", () => {
    expect(displayEntitlement({ shot: false })).toBeNull();
  });
});
