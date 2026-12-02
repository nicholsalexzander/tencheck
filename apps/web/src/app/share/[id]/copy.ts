import { backCenteringDisplayLabel } from "@/lib/scan-result-ui";

export function sharePageCopy(grader: string): { backCenteringNote: string | null } {
  return { backCenteringNote: backCenteringDisplayLabel(grader) };
}
