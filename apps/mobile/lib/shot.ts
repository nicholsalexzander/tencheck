import { tryParseGraderId, type GraderId } from "@tencheck/shared";
import { useGlobalSearchParams } from "expo-router";
import { firstParam, isEmptyParam, isShotParam } from "./shot-params";

export { isEmptyParam, isShotParam };

export function useShotMode(): boolean {
  const params = useGlobalSearchParams();
  return isShotParam(params.shot);
}

export function useShotEmpty(): boolean {
  const params = useGlobalSearchParams();
  return isEmptyParam(params.empty);
}

export function useShotGrader(): GraderId | null {
  const params = useGlobalSearchParams();
  const raw = firstParam(params.grader);
  if (!raw) return null;
  const parsed = tryParseGraderId(raw);
  return parsed;
}

export function useShotFocus(): string | undefined {
  const params = useGlobalSearchParams();
  return firstParam(params.focus);
}
