import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time Bearer comparison. Missing header, missing secret, or a
 * wrong token all return false. Never logs the token.
 */
export function bearerTokenMatches(
  authorization: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (typeof authorization !== "string" || typeof secret !== "string") return false;
  if (!secret) return false;
  const trimmed = authorization.trim();
  const prefix = "Bearer ";
  if (trimmed.length < prefix.length) return false;
  if (trimmed.slice(0, prefix.length).toLowerCase() !== "bearer ") return false;
  const token = trimmed.slice(prefix.length).trim();
  if (!token) return false;
  const got = Buffer.from(token);
  const want = Buffer.from(secret);
  if (got.length !== want.length) return false;
  return timingSafeEqual(got, want);
}

export function cronSecretAuthorized(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  return bearerTokenMatches(request.headers.get("authorization"), env.CRON_SECRET);
}

export function adminCaptureTokenAuthorized(
  request: Request,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return bearerTokenMatches(request.headers.get("authorization"), env.FAILED_SCAN_CAPTURE_TOKEN);
}
