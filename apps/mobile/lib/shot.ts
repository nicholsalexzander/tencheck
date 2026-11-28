import { parseGraderId, type GraderId } from "@tencheck/shared";
import { useGlobalSearchParams } from "expo-router";

export function isShotParam(value: unknown): boolean {
  if (value === "1" || value === "true") return true;
  if (Array.isArray(value) && isShotParam(value[0])) return true;
  return process.env.EXPO_PUBLIC_SHOT === "1";
}

function first(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

export function useShotMode(): boolean {
  const params = useGlobalSearchParams();
  return isShotParam(params.shot);
}

export function useShotGrader(): GraderId | null {
  const params = useGlobalSearchParams();
  const raw = first(params.grader);
  return raw ? parseGraderId(raw) : null;
}

export function useShotFocus(): string | undefined {
  const params = useGlobalSearchParams();
  return first(params.focus);
}
