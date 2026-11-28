import { useGlobalSearchParams } from "expo-router";

export function isShotParam(value: unknown): boolean {
  if (value === "1" || value === "true") return true;
  if (Array.isArray(value) && isShotParam(value[0])) return true;
  return process.env.EXPO_PUBLIC_SHOT === "1";
}

export function useShotMode(): boolean {
  const params = useGlobalSearchParams();
  return isShotParam(params.shot);
}
