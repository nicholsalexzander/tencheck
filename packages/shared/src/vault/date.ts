import type { HistoryRange } from "./types";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Local calendar date for `now`.
 * Pass `timeZone` (IANA) in tests so idempotency is not tied to the host TZ.
 */
export function localCalendarDate(now: Date, timeZone?: string): string {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (!year || !month || !day) {
      throw new Error(`Could not format calendar date for ${timeZone}`);
    }
    return `${year}-${month}-${day}`;
  }
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(date: string): { year: number; month: number; day: number } {
  const match = DATE_RE.exec(date);
  if (!match) throw new Error(`Invalid YYYY-MM-DD date: ${date}`);
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function addDays(date: string, days: number): string {
  const { year, month, day } = parseIsoDate(date);
  const utc = Date.UTC(year, month - 1, day + days);
  const next = new Date(utc);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function historyStartDate(range: HistoryRange, today: string): string | null {
  if (range === "all") return null;
  const days = range === "7d" ? 6 : range === "30d" ? 29 : 89;
  return addDays(today, -days);
}

export function isIsoDate(value: string): boolean {
  return DATE_RE.test(value);
}
