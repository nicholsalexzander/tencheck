import {
  VAULT_UNDO_WINDOW_MS,
  applyVaultQuery,
  totalValue,
  type GraderId,
  type HistoryPoint,
  type VaultItem,
  type VaultSortField,
} from "@tencheck/shared";

export type VaultGraderFilter = GraderId | "all";

export type VaultListFilter = {
  grader: VaultGraderFilter;
  sort: VaultSortField;
};

export function filterVault(items: VaultItem[], filter: VaultListFilter): VaultItem[] {
  return applyVaultQuery(items, {
    grader: filter.grader === "all" ? undefined : filter.grader,
    sort: { field: filter.sort, direction: "desc" },
  });
}

export function vaultTotal(items: VaultItem[], filter: VaultListFilter): number {
  return totalValue(items, {
    grader: filter.grader === "all" ? undefined : filter.grader,
  });
}

export type UndoState = {
  id: string;
  expiresAt: number;
};

export function beginUndo(id: string, now: number, windowMs = VAULT_UNDO_WINDOW_MS): UndoState {
  return { id, expiresAt: now + windowMs };
}

export function isUndoActive(state: UndoState | null, now: number): boolean {
  return !!state && now < state.expiresAt;
}

export function historyTotals(points: HistoryPoint[]): number[] {
  return points.map((p) => p.total);
}

/** Two or more snapshots make a chart; fewer is a blank dashed strip. */
export function hasSparklineSeries(points: readonly unknown[]): boolean {
  return points.length >= 2;
}

export function hasVaultItems(items: VaultItem[]): boolean {
  return items.length > 0;
}

/** Hide Export JSON when the vault has nothing to export. */
export function canExportVault(items: VaultItem[]): boolean {
  return hasVaultItems(items);
}

export type HistoryChange = {
  date: string;
  total: number;
  delta: number | null;
  pct: number | null;
  isSample: boolean;
};

/** Day-over-day dollar and percent change. First snapshot has no previous day. */
export function dayOverDayChange(
  current: number,
  previous: number | undefined,
): { delta: number | null; pct: number | null } {
  if (previous === undefined) return { delta: null, pct: null };
  const delta = current - previous;
  if (previous === 0) return { delta, pct: null };
  return { delta, pct: (delta / previous) * 100 };
}

export function historyDayChanges(points: HistoryPoint[]): HistoryChange[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((point, index) => {
    const previous = index === 0 ? undefined : sorted[index - 1]!.total;
    const { delta, pct } = dayOverDayChange(point.total, previous);
    return {
      date: point.date,
      total: point.total,
      delta,
      pct,
      isSample: point.isSample,
    };
  });
}

export type HistoryGroup = {
  key: string;
  label: string;
  rows: HistoryChange[];
};

function parseDayUtc(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
}

function formatDayUtc(isoDate: string, opts: Intl.DateTimeFormatOptions): string {
  return parseDayUtc(isoDate).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

/** Monday (UTC) of the week containing isoDate (YYYY-MM-DD). */
export function weekStartMonday(isoDate: string): string {
  const date = parseDayUtc(isoDate);
  const weekday = date.getUTCDay();
  const offset = weekday === 0 ? 6 : weekday - 1;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function weekEndSunday(weekStart: string): string {
  const date = parseDayUtc(weekStart);
  date.setUTCDate(date.getUTCDate() + 6);
  return date.toISOString().slice(0, 10);
}

function weekLabel(weekStart: string, latestWeekStart: string): string {
  if (weekStart === latestWeekStart) return "This week";
  const startLabel = formatDayUtc(weekStart, { month: "short", day: "numeric" });
  const endLabel = formatDayUtc(weekEndSunday(weekStart), { month: "short", day: "numeric" });
  return `${startLabel}–${endLabel}`;
}

export function formatHistoryDay(isoDate: string): string {
  return formatDayUtc(isoDate, { month: "short", day: "numeric" });
}

/** Newest week first; newest day first inside each week. */
export function groupHistoryByWeek(changes: HistoryChange[]): HistoryGroup[] {
  if (changes.length === 0) return [];
  const latest = [...changes].sort((a, b) => b.date.localeCompare(a.date))[0]!;
  const latestWeek = weekStartMonday(latest.date);
  const buckets = new Map<string, HistoryChange[]>();
  for (const row of changes) {
    const key = weekStartMonday(row.date);
    const list = buckets.get(key) ?? [];
    list.push(row);
    buckets.set(key, list);
  }
  return [...buckets.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((key) => ({
      key,
      label: weekLabel(key, latestWeek),
      rows: (buckets.get(key) ?? []).sort((a, b) => b.date.localeCompare(a.date)),
    }));
}

export const VAULT_SORTS: { field: VaultSortField; label: string }[] = [
  { field: "date", label: "Date" },
  { field: "value", label: "Value" },
  { field: "grade", label: "Grade" },
];

export const VAULT_GRADER_FILTERS: VaultGraderFilter[] = ["all", "PSA", "CGC", "SGC"];
