export function newId(prefix = "scn"): string {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function formatMoney(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  }
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatGradeRange(low: number, high: number): string {
  return low === high ? `PSA ${low}` : `PSA ${low}–${high}`;
}

export function remainingLabel(remaining: number, paid: boolean): string {
  if (paid || !Number.isFinite(remaining)) return "Unlimited scans";
  if (remaining <= 0) return "No free scans left";
  if (remaining === 1) return "1 free scan left";
  return `${remaining} free scans left`;
}
