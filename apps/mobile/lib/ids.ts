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
export function formatGradeRange(low: number, high: number, _grader?: GraderId): string {
  return low === high ? String(low) : `${low}–${high}`;
}

export function remainingLabel(remaining: number, paid: boolean): string {
  if (paid || !Number.isFinite(remaining)) return "Unlimited scans";
  if (remaining <= 0) return "No free scans left";
  if (remaining === 1) return "1 free scan left";
  return `${remaining} free scans left`;
}

export function freeScansCopy(remaining: number, paid: boolean, limit = FREE_SCAN_LIMIT): string {
  if (paid || !Number.isFinite(remaining)) return "Unlimited scans";
  if (remaining <= 0) return "No free scans left";
  return `${remaining} of ${limit} free scans left`;
}

export function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
