import type { ScanDraft } from "./types";

let draft: ScanDraft | null = null;

export function setScanDraft(next: ScanDraft | null) {
  draft = next;
}

export function getScanDraft(): ScanDraft | null {
  return draft;
}

export function clearScanDraft() {
  draft = null;
}
