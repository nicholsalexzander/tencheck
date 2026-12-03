/**
 * TestFlight build 4 called http://localhost:3000 because app config fell back
 * to that default and the iOS workflow never set EXPO_PUBLIC_API_URL.
 * A release binary must not ship a localhost (or any http) API target.
 */

const LOOPBACK_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
  "10.0.2.2",
]);

export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (LOOPBACK_HOSTS.has(host)) return true;
  return host.endsWith(".localhost");
}

/**
 * A usable production API URL is https, non-loopback, and parseable.
 * Missing, blank, http, or localhost values are not usable — the app must
 * run the on-device preview grader instead of fetching.
 */
export function isUsableHttpsApiUrl(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return false;
    if (isLoopbackHost(url.hostname)) return false;
    return Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function normalizeApiBaseUrl(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

/**
 * Join a baked API origin with a path like `/api/scans`.
 * If the origin already ends in `/api`, do not produce `/api/api/...`.
 */
export function joinApiPath(base: string, path: string): string {
  const normalizedBase = normalizeApiBaseUrl(base);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (normalizedBase.endsWith("/api") && normalizedPath.startsWith("/api/")) {
    return `${normalizedBase}${normalizedPath.slice(4)}`;
  }
  return `${normalizedBase}${normalizedPath}`;
}

function apiBaseUrlFromExtra(extra: unknown): string | undefined {
  if (!extra || typeof extra !== "object" || Array.isArray(extra)) return undefined;
  const url = (extra as { apiBaseUrl?: unknown }).apiBaseUrl;
  return typeof url === "string" && url.trim() ? url : undefined;
}

/**
 * Release binaries sometimes expose extra on expoConfig, the embedded
 * manifest, or manifest2.expoClient — not only Constants.expoConfig.
 */
export function extraApiUrlFromEmbeddedConfig(input: {
  expoConfigExtra?: unknown;
  manifestExtra?: unknown;
  manifest2ExpoClientExtra?: unknown;
}): string | undefined {
  return (
    apiBaseUrlFromExtra(input.expoConfigExtra) ??
    apiBaseUrlFromExtra(input.manifestExtra) ??
    apiBaseUrlFromExtra(input.manifest2ExpoClientExtra)
  );
}

/**
 * First usable https URL in `candidates` (env, then extra, then anything else).
 * Returns null when none are usable — callers must enter preview mode.
 */
export function resolveApiBaseUrl(
  candidates: Array<string | null | undefined>,
): string | null {
  for (const candidate of candidates) {
    if (!isUsableHttpsApiUrl(candidate)) continue;
    return normalizeApiBaseUrl(candidate as string);
  }
  return null;
}

export function isPreviewApiConfig(
  candidates: Array<string | null | undefined>,
): boolean {
  return resolveApiBaseUrl(candidates) === null;
}
