import { describe, expect, it } from "vitest";
import { VAULT_UNDO_WINDOW_MS } from "@tencheck/shared";
import { demoVaultHistory, demoVaultItems, demoVaultTotal } from "./vault-demo";
import {
  beginUndo,
  filterVault,
  historyTotals,
  isUndoActive,
  vaultTotal,
} from "./vault-view";

describe("Vault sort and filter", () => {
  const items = demoVaultItems();

  it("sums the seeded collection to the Nightvault $1,284 total", () => {
    expect(demoVaultTotal()).toBe(1284);
    expect(vaultTotal(items, { grader: "all", sort: "date" })).toBe(1284);
  });

  it("filters by grader", () => {
    const psa = filterVault(items, { grader: "PSA", sort: "date" });
    expect(psa.every((i) => i.grader === "PSA")).toBe(true);
    expect(psa.length).toBeGreaterThan(0);
    const cgc = filterVault(items, { grader: "CGC", sort: "date" });
    expect(cgc.every((i) => i.grader === "CGC")).toBe(true);
  });

  it("sorts by value descending", () => {
    const byValue = filterVault(items, { grader: "all", sort: "value" });
    for (let i = 1; i < byValue.length; i++) {
      expect(byValue[i - 1]!.value.amount).toBeGreaterThanOrEqual(byValue[i]!.value.amount);
    }
  });

  it("sorts by grade descending", () => {
    const byGrade = filterVault(items, { grader: "all", sort: "grade" });
    for (let i = 1; i < byGrade.length; i++) {
      expect(byGrade[i - 1]!.grade.predicted).toBeGreaterThanOrEqual(byGrade[i]!.grade.predicted);
    }
  });

  it("sorts by date descending", () => {
    const byDate = filterVault(items, { grader: "all", sort: "date" });
    for (let i = 1; i < byDate.length; i++) {
      expect(byDate[i - 1]!.scanDate >= byDate[i]!.scanDate).toBe(true);
    }
  });
});

describe("Vault undo window", () => {
  it("keeps undo active inside the window and expires after", () => {
    const now = 1_000_000;
    const state = beginUndo("demo-ember", now);
    expect(isUndoActive(state, now + 100)).toBe(true);
    expect(isUndoActive(state, now + VAULT_UNDO_WINDOW_MS - 1)).toBe(true);
    expect(isUndoActive(state, now + VAULT_UNDO_WINDOW_MS + 1)).toBe(false);
    expect(isUndoActive(null, now)).toBe(false);
  });
});

describe("Vault history", () => {
  it("ends on the live collection total for the chart", () => {
    const series = demoVaultHistory();
    expect(series.length).toBeGreaterThan(5);
    expect(series[series.length - 1]!.total).toBe(demoVaultTotal());
    expect(historyTotals(series).every((n) => n > 0)).toBe(true);
    expect(series.every((p) => p.isSample)).toBe(true);
  });
});
