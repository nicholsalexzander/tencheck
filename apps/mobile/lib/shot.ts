import { parseGraderId, type GraderId } from "@tencheck/shared";
import { useGlobalSearchParams } from "expo-router";
import { firstParam, isShotParam } from "./shot-params";

export { isShotParam };

export function useShotMode(): boolean {
  const params = useGlobalSearchParams();
  return isShotParam(params.shot);
}

export function useShotGrader(): GraderId | null {
  const params = useGlobalSearchParams();
  const raw = firstParam(params.grader);
  return raw ? parseGraderId(raw) : null;
}

export function useShotFocus(): string | undefined {
  const params = useGlobalSearchParams();
  return firstParam(params.focus);
}
