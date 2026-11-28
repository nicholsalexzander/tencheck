export function isShotParam(value: unknown): boolean {
  if (value === "1" || value === "true") return true;
  if (Array.isArray(value) && isShotParam(value[0])) return true;
  return process.env.EXPO_PUBLIC_SHOT === "1";
}

export function isEmptyParam(value: unknown): boolean {
  if (value === "1" || value === "true") return true;
  if (Array.isArray(value) && isEmptyParam(value[0])) return true;
  return false;
}

export function firstParam(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}
