import { describe, expect, it } from "vitest";
import { formatGradeRange, formatMoney, formatMoneyParts, freeScansCopy, greetingForHour, paywallHeadline, remainingLabel } from "./ids";

describe("Nightvault formatters", () => {
  it("shows a numeric grade range without a hardcoded PSA prefix", () => {
    expect(formatGradeRange(8, 9)).toBe("8–9");
    expect(formatGradeRange(10, 10, "SGC")).toBe("10");
  });

  it("formats the collection total like the mockup", () => {
    expect(formatMoneyParts(1284).whole).toBe("$1,284");
    expect(formatMoneyParts(1284).cents).toBe(".00");
    expect(formatMoney(64)).toBe("$64");
  });

  it("copies remaining free scans as N of 3", () => {
    expect(freeScansCopy(2, false)).toBe("2 of 3 free scans left");
    expect(freeScansCopy(0, false)).toBe("No free scans left");
    expect(remainingLabel(2, false)).toBe(freeScansCopy(2, false));
    expect(remainingLabel(3, false)).toBe("3 of 3 free scans left");
  });

  it("uses remaining copy on the paywall until scans are gone", () => {
    expect(paywallHeadline(2, false)).toBe(freeScansCopy(2, false));
    expect(paywallHeadline(3, false)).toBe("3 of 3 free scans left");
    expect(paywallHeadline(0, false)).toBe("You've used your 3 free scans");
    expect(paywallHeadline(0, false)).not.toBe(freeScansCopy(0, false));
    expect(paywallHeadline(Number.POSITIVE_INFINITY, true)).toBe("Unlimited scans");
  });

  it("greets by hour", () => {
    expect(greetingForHour(20)).toBe("Good evening");
    expect(greetingForHour(9)).toBe("Good morning");
  });
});
