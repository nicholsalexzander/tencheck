import { FREE_TO_PAID_WINDOW_DAYS } from "./constants";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Preview free-to-paid conversion: a user converts if they record
 * sandbox_purchase_completed within 35 days of their first scan_started.
 * Sandbox purchases are not production paid starts.
 */
export function convertedWithinWindow(
  firstScanStartedAt: Date | string,
  purchaseAt: Date | string | null | undefined,
  windowDays = FREE_TO_PAID_WINDOW_DAYS,
): boolean {
  if (!purchaseAt) return false;
  const start = firstScanStartedAt instanceof Date ? firstScanStartedAt : new Date(firstScanStartedAt);
  const buy = purchaseAt instanceof Date ? purchaseAt : new Date(purchaseAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(buy.getTime())) return false;
  if (buy.getTime() < start.getTime()) return false;
  return buy.getTime() - start.getTime() < windowDays * MS_PER_DAY;
}

export type ConversionEvent = {
  event_name: string;
  user_id: string;
  ts: string;
};

export function previewConversion(events: ConversionEvent[], now = new Date()) {
  const firstStart = new Map<string, string>();
  const firstPurchase = new Map<string, string>();
  for (const event of events) {
    if (event.event_name === "scan_started") {
      const existing = firstStart.get(event.user_id);
      if (!existing || event.ts < existing) firstStart.set(event.user_id, event.ts);
    }
    if (event.event_name === "sandbox_purchase_completed") {
      const existing = firstPurchase.get(event.user_id);
      if (!existing || event.ts < existing) firstPurchase.set(event.user_id, event.ts);
    }
  }
  let cohort = 0;
  let converted = 0;
  let inWindow = 0;
  for (const [userId, started] of firstStart) {
    cohort += 1;
    const mature = now.getTime() - new Date(started).getTime() >= FREE_TO_PAID_WINDOW_DAYS * MS_PER_DAY;
    if (!mature) inWindow += 1;
    if (convertedWithinWindow(started, firstPurchase.get(userId) ?? null)) converted += 1;
  }
  return {
    windowDays: FREE_TO_PAID_WINDOW_DAYS,
    cohort_users: cohort,
    converted_users: converted,
    immature_cohort_users: inWindow,
    rate: cohort === 0 ? null : converted / cohort,
  };
}
