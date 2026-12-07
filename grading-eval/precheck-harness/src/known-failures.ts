/**
 * The 0.97 confident-outline hard rule is never weakened. known-failures.json is an explicit list of
 * cells that already fail it at the pinned ref: they are reported as [known] rather than treated as a
 * surprise. The run still exits 1 when the list and the run disagree:
 *
 *   - a new failure (unlisted row, or a new cell on a listed row)
 *   - a listed cell that now passes (the entry should be removed)
 *   - a listed cell whose IoU moved by more than iou_tolerance (0.01)
 *
 * A listed IoU may drift by at most iou_tolerance inclusive; anything larger is a change.
 */
export const DEFAULT_IOU_TOLERANCE = 0.01;
export type Column = "orig" | "app72" | "app85_72";
export const KNOWN_COLUMNS: Column[] = ["orig", "app72", "app85_72"];

export type KnownCell = { iou: number | null };
export type KnownRow = {
  case_id: string;
  reason: string;
  cells: Partial<Record<Column, KnownCell>>;
  locator_note?: string;
  ground_truth_method?: string;
};
export type KnownFailuresFile = {
  description?: string;
  iou_tolerance?: number;
  checked_ref?: string;
  checked_date?: string;
  known: KnownRow[];
};
export type ActualFail = { case_id: string; column: Column; iou: number | null };
export type KnownIssue = {
  kind: "unknown" | "stale" | "new_cell" | "moved";
  case_id: string;
  column: Column;
  message: string;
  listed_iou?: number | null;
  actual_iou?: number | null;
};

export function parseKnownFailures(raw: unknown): KnownFailuresFile {
  if (!raw || typeof raw !== "object") throw new Error("known-failures.json: expected an object");
  const f = raw as KnownFailuresFile;
  if (!Array.isArray(f.known)) throw new Error("known-failures.json: missing known[]");
  for (const row of f.known) {
    if (!row?.case_id || !row.reason || !row.cells || typeof row.cells !== "object") {
      throw new Error(`known-failures.json: row ${row?.case_id ?? "?"} needs case_id, reason, cells`);
    }
    if (!Object.keys(row.cells).length) throw new Error(`known-failures.json: ${row.case_id} has no cells`);
  }
  return f;
}

export function reconcileKnownFailures(
  actual: ActualFail[],
  file: KnownFailuresFile,
  tolerance = file.iou_tolerance ?? DEFAULT_IOU_TOLERANCE,
): { ok: boolean; issues: KnownIssue[] } {
  const issues: KnownIssue[] = [];
  const listed = new Map(file.known.map((r) => [r.case_id, r]));
  const actualBy = new Map<string, ActualFail>();
  for (const a of actual) actualBy.set(`${a.case_id}:${a.column}`, a);

  for (const a of actual) {
    const row = listed.get(a.case_id);
    if (!row) {
      issues.push({ kind: "unknown", case_id: a.case_id, column: a.column, actual_iou: a.iou,
        message: `new hard failure ${a.case_id} [${a.column}] IoU ${fmt(a.iou)} is not in known-failures.json` });
      continue;
    }
    if (!(a.column in row.cells)) {
      issues.push({ kind: "new_cell", case_id: a.case_id, column: a.column, actual_iou: a.iou,
        message: `listed row ${a.case_id} has a new failing cell [${a.column}] IoU ${fmt(a.iou)} (not in the list)` });
    }
  }

  for (const row of file.known) {
    for (const col of Object.keys(row.cells) as Column[]) {
      const want = row.cells[col]!;
      const got = actualBy.get(`${row.case_id}:${col}`);
      if (!got) {
        issues.push({ kind: "stale", case_id: row.case_id, column: col, listed_iou: want.iou,
          message: `listed cell ${row.case_id} [${col}] now passes (IoU was ${fmt(want.iou)}); remove it from the list` });
        continue;
      }
      if (!iouClose(want.iou, got.iou, tolerance)) {
        issues.push({ kind: "moved", case_id: row.case_id, column: col, listed_iou: want.iou, actual_iou: got.iou,
          message: `listed cell ${row.case_id} [${col}] IoU moved from ${fmt(want.iou)} to ${fmt(got.iou)} (tolerance ${tolerance})` });
      }
    }
  }
  return { ok: issues.length === 0, issues };
}

function iouClose(listed: number | null | undefined, actual: number | null, tol: number): boolean {
  if (listed == null && actual == null) return true;
  if (listed == null || actual == null) return false;
  return Math.abs(listed - actual) <= tol + 1e-12;
}

function fmt(n: number | null | undefined): string {
  return n == null ? "n/a" : n.toFixed(3);
}
