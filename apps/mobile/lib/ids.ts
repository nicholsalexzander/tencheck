import { FREE_SCAN_LIMIT, type GraderId } from "@tencheck/shared";

export function newId(prefix = "scn"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function formatMoney(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  return `${sign}$${abs.toFixed(abs % 1 === 0 ? 0 : 2)}`;
}

export function formatMoneyParts(n: number): { whole: string; cents: string } {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const [wholeRaw, centsRaw] = abs.toFixed(2).split(".");
  const wholeNum = Number(wholeRaw);
  const whole = `${sign}$${wholeNum.toLocaleString("en-US")}`;
  return { whole, cents: `.${centsRaw}` };
}

/** Numeric range only. Company name lives on the grader chip, not in the hero. */
export function formatGradeRange(
  low: number | null,
  high: number | null,
  _grader?: GraderId,
  kind?: "retake" | "cannot_grade",
): string {
  if (low == null || high == null) return kind === "cannot_grade" ? "Cannot grade" : "Retake";
  return low === high ? String(low) : `${low}–${high}`;
}

export function freeScansCopy(remaining: number, paid: boolean, limit = FREE_SCAN_LIMIT): string {
  if (paid || !Number.isFinite(remaining)) return "Unlimited scans";
  if (remaining <= 0) return "No free scans left";
  return `${remaining} of ${limit} free scans left`;
}

/** Same string as Home. Settings must not invent a shorter form. */
export function remainingLabel(remaining: number, paid: boolean, limit = FREE_SCAN_LIMIT): string {
  return freeScansCopy(remaining, paid, limit);
}

/**
 * Paywall lede from the same remaining/limit source as Home and Settings.
 * Remaining scans reuse freeScansCopy; the spent line is paywall-only.
 */
export function paywallHeadline(remaining: number, paid: boolean, limit = FREE_SCAN_LIMIT): string {
  if (paid || !Number.isFinite(remaining)) return "Unlimited scans";
  if (remaining <= 0) return `You've used your ${limit} free scans`;
  return freeScansCopy(remaining, paid, limit);
}

export function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
