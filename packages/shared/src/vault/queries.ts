import { historyStartDate } from "./date";
import type { HistoryPoint, HistoryRange, VaultItem, VaultQuery, ValueSnapshot } from "./types";

export function activeItems(items: VaultItem[]): VaultItem[] {
  return items.filter((item) => item.deletedAt == null);
}

export function compareVaultItems(
  a: VaultItem,
  b: VaultItem,
  field: NonNullable<VaultQuery["sort"]>["field"],
  direction: NonNullable<VaultQuery["sort"]>["direction"],
): number {
  let cmp = 0;
  if (field === "value") cmp = a.value.amount - b.value.amount;
  else if (field === "grade") cmp = a.grade.predicted - b.grade.predicted;
  else cmp = a.scanDate.localeCompare(b.scanDate) || a.createdAt.localeCompare(b.createdAt);
  if (cmp === 0) cmp = a.id.localeCompare(b.id);
  return direction === "asc" ? cmp : -cmp;
}

export function applyVaultQuery(items: VaultItem[], query: VaultQuery = {}): VaultItem[] {
  let out = query.includeDeleted ? items.slice() : activeItems(items);
  if (query.grader) out = out.filter((item) => item.grader === query.grader);
  if (query.gameOrSport) out = out.filter((item) => item.card.gameOrSport === query.gameOrSport);
  if (query.set) out = out.filter((item) => item.card.set === query.set);
  const field = query.sort?.field ?? "date";
  const direction = query.sort?.direction ?? "desc";
  out.sort((a, b) => compareVaultItems(a, b, field, direction));
  return out;
}

export function totalValue(items: VaultItem[], query: VaultQuery = {}): number {
  return applyVaultQuery(items, { ...query, includeDeleted: false }).reduce(
    (sum, item) => sum + item.value.amount,
    0,
  );
}

export function historySeries(
  snapshots: ValueSnapshot[],
  range: HistoryRange,
  today: string,
): HistoryPoint[] {
  const start = historyStartDate(range, today);
  return snapshots
    .filter((snap) => (start == null ? true : snap.date >= start && snap.date <= today))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((snap) => ({
      date: snap.date,
      total: snap.collectionTotal,
      providerId: snap.providerId,
      isSample: snap.isSample,
    }));
}
