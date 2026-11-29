import { describe, expect, it } from "vitest";
import { VAULT_UNDO_WINDOW_MS } from "@tencheck/shared";
import { demoVaultHistory, demoVaultItems, demoVaultTotal } from "./vault-demo";
import {
  beginUndo,
  canExportVault,
  hasVaultItems,
  dayOverDayChange,
  filterVault,
  formatHistoryDay,
  groupHistoryByWeek,
  hasSparklineSeries,
  historyDayChanges,
  historyTotals,
  isUndoActive,
  vaultTotal,
  weekStartMonday,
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

  it("hides the sparkline when there are fewer than two snapshots", () => {
    expect(hasSparklineSeries([])).toBe(false);
    expect(hasSparklineSeries([{ date: "2026-11-01", total: 0, providerId: "sample", isSample: true }])).toBe(false);
    expect(hasSparklineSeries(demoVaultHistory())).toBe(true);
  });

  it("hides Export JSON and filter chips when the vault is empty", () => {
    expect(hasVaultItems([])).toBe(false);
    expect(canExportVault([])).toBe(false);
    expect(hasVaultItems(demoVaultItems())).toBe(true);
    expect(canExportVault(demoVaultItems())).toBe(true);
  });
});

describe("day-over-day change", () => {
  it("has no change on the first snapshot", () => {
    expect(dayOverDayChange(960, undefined)).toEqual({ delta: null, pct: null });
  });

  it("computes dollar and percent change from the previous day", () => {
    expect(dayOverDayChange(1100, 1000)).toEqual({ delta: 100, pct: 10 });
    expect(dayOverDayChange(950, 1000)).toEqual({ delta: -50, pct: -5 });
    expect(dayOverDayChange(1000, 1000)).toEqual({ delta: 0, pct: 0 });
  });

  it("omits percent when the previous total is zero", () => {
    expect(dayOverDayChange(40, 0)).toEqual({ delta: 40, pct: null });
  });

  it("walks a series in date order even if the input is shuffled", () => {
    const rows = historyDayChanges([
      { date: "2026-11-17", total: 1006, providerId: "sample", isSample: true },
      { date: "2026-11-15", total: 960, providerId: "sample", isSample: true },
      { date: "2026-11-16", total: 993, providerId: "sample", isSample: true },
    ]);
    expect(rows.map((r) => r.date)).toEqual(["2026-11-15", "2026-11-16", "2026-11-17"]);
    expect(rows[0]).toMatchObject({ total: 960, delta: null, pct: null });
    expect(rows[1]!.delta).toBe(33);
    expect(rows[1]!.pct).toBeCloseTo((33 / 960) * 100);
    expect(rows[2]!.delta).toBe(13);
  });

  it("matches demo history last-day change vs the prior snapshot", () => {
    const series = demoVaultHistory();
    const rows = historyDayChanges(series);
    const last = rows[rows.length - 1]!;
    const prev = series[series.length - 2]!;
    expect(last.total).toBe(demoVaultTotal());
    expect(last.delta).toBe(last.total - prev.total);
    expect(last.pct).toBeCloseTo(((last.total - prev.total) / prev.total) * 100);
    expect(last.isSample).toBe(true);
  });
});

describe("history week groups", () => {
  it("groups by Monday week, newest first, with This week on the latest", () => {
    const rows = historyDayChanges([
      { date: "2026-11-15", total: 960, providerId: "sample", isSample: true },
      { date: "2026-11-16", total: 993, providerId: "sample", isSample: true },
      { date: "2026-11-23", total: 1204, providerId: "sample", isSample: true },
      { date: "2026-11-28", total: 1284, providerId: "sample", isSample: true },
    ]);
    expect(weekStartMonday("2026-11-28")).toBe("2026-11-23");
    expect(weekStartMonday("2026-11-15")).toBe("2026-11-09");
    const groups = groupHistoryByWeek(rows);
    expect(groups.map((g) => g.label)).toEqual(["This week", "Nov 16–Nov 22", "Nov 9–Nov 15"]);
    expect(groups[0]!.rows.map((r) => r.date)).toEqual(["2026-11-28", "2026-11-23"]);
    expect(formatHistoryDay("2026-11-28")).toBe("Nov 28");
  });
});
