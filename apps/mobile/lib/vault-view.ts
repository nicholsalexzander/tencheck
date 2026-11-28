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

export const VAULT_SORTS: { field: VaultSortField; label: string }[] = [
  { field: "date", label: "Date" },
  { field: "value", label: "Value" },
  { field: "grade", label: "Grade" },
];

export const VAULT_GRADER_FILTERS: VaultGraderFilter[] = ["all", "PSA", "CGC", "SGC"];
