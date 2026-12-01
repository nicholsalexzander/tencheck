import { computeEntitlement, type Entitlement } from "@tencheck/shared";

/**
 * Shot-mode seed: one completed scan so Home and Settings both show
 * "2 of 3 free scans left". Empty-state shots pass completedScanCount 0.
 */
export const SHOT_COMPLETED_SCANS = 1;

export function shotEntitlement(completedScanCount = SHOT_COMPLETED_SCANS): Entitlement {
  return computeEntitlement({ completedScanCount, plan: "free" });
}

export function displayEntitlement(opts: { shot: boolean; empty?: boolean }): Entitlement | null {
  if (!opts.shot) return null;
  return shotEntitlement(opts.empty ? 0 : SHOT_COMPLETED_SCANS);
}
