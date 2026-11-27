import { FREE_SCAN_LIMIT } from "./constants";

export type PlanId = "free" | "monthly" | "annual";

export type Entitlement = {
  plan: PlanId;
  paid: boolean;
  scansUsed: number;
  freeLimit: number;
  scansRemaining: number;
  canScan: boolean;
};

export function computeEntitlement(input: {
  completedScanCount: number;
  plan: PlanId;
  planExpiresAt?: Date | string | null;
  now?: Date;
}): Entitlement {
  const now = input.now ?? new Date();
  const expires =
    input.planExpiresAt == null
      ? null
      : input.planExpiresAt instanceof Date
        ? input.planExpiresAt
        : new Date(input.planExpiresAt);
  const paid =
    (input.plan === "monthly" || input.plan === "annual") &&
    (expires == null || expires.getTime() > now.getTime());
  const scansUsed = Math.max(0, input.completedScanCount);
  const scansRemaining = paid ? Number.POSITIVE_INFINITY : Math.max(0, FREE_SCAN_LIMIT - scansUsed);
  return {
    plan: paid ? input.plan : "free",
    paid,
    scansUsed,
    freeLimit: FREE_SCAN_LIMIT,
    scansRemaining: paid ? Number.POSITIVE_INFINITY : scansRemaining,
    canScan: paid || scansUsed < FREE_SCAN_LIMIT,
  };
}

export function remainingFreeScans(completedScanCount: number, paid: boolean): number {
  if (paid) return Number.POSITIVE_INFINITY;
  return Math.max(0, FREE_SCAN_LIMIT - Math.max(0, completedScanCount));
}
