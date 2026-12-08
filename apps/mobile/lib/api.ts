import Constants from "expo-constants";
import {
  SCAN_CLIENT_TIMEOUT_MS,
  extraApiUrlFromEmbeddedConfig,
  friendlyNetworkError,
  joinApiPath,
  mapScanFailure,
  resolveApiBaseUrl,
  type FriendlyErrorShape,
  type ScanStage,
} from "@tencheck/shared";
import { appVersionFromConstants } from "./app-version";
import { wireParentAbort } from "./scan-abort";
import { loadOrCreateDeviceId } from "./storage";

/** Non-scan calls (me, purchases). The scan POST uses SCAN_CLIENT_TIMEOUT_MS (115s). */
const REQUEST_TIMEOUT_MS = 20_000;

export type ApiInit = RequestInit & { timeoutMs?: number };

export class ApiError extends Error {
  readonly code: FriendlyErrorShape["code"];
  readonly retryable: boolean;
  readonly status?: number;
  readonly debug: string;
  readonly stage?: ScanStage;

  constructor(shape: FriendlyErrorShape, status?: number) {
    super(shape.message);
    this.name = "ApiError";
    this.code = shape.code;
    this.retryable = shape.retryable;
    this.status = status;
    this.debug = shape.debug;
    this.stage = shape.stage;
  }
}

function extraApiUrl(): string | undefined {
  const constants = Constants as {
    expoConfig?: { extra?: unknown } | null;
    manifest?: { extra?: unknown } | null;
    manifest2?: { extra?: { expoClient?: { extra?: unknown } } } | null;
  };
  return extraApiUrlFromEmbeddedConfig({
    expoConfigExtra: constants.expoConfig?.extra,
    manifestExtra: constants.manifest?.extra,
    manifest2ExpoClientExtra: constants.manifest2?.extra?.expoClient?.extra,
  });
}

export function apiBaseUrl(): string | null {
  return resolveApiBaseUrl([process.env.EXPO_PUBLIC_API_URL, extraApiUrl()]);
}

export function isPreviewMode(): boolean {
  return apiBaseUrl() === null;
}

export function apiUrl(path: string): string | null {
  const base = apiBaseUrl();
  if (!base) return null;
  return joinApiPath(base, path);
}

function isOffline(): boolean {
  if (typeof navigator !== "undefined" && "onLine" in navigator) {
    return navigator.onLine === false;
  }
  return false;
}

export async function getDeviceId(): Promise<string> {
  return loadOrCreateDeviceId();
}

export async function api(path: string, init: ApiInit = {}): Promise<Response> {
  const url = apiUrl(path);
  if (!url) {
    throw new ApiError(friendlyNetworkError(new Error("no api"), { offline: false, stage: "upload" }));
  }
  if (isOffline()) {
    throw new ApiError(friendlyNetworkError(new Error("offline"), { offline: true, stage: "upload" }));
  }

  const deviceId = await getDeviceId();
  const { timeoutMs, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set("x-device-id", deviceId);
  headers.set("x-app-version", appVersionFromConstants(Constants));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs ?? REQUEST_TIMEOUT_MS);
  const unwireParent = wireParentAbort(controller, rest.signal);

  try {
    const res = await fetch(url, {
      ...rest,
      headers,
      signal: controller.signal,
    });
    return res;
  } catch (err) {
    throw new ApiError(mapScanFailure({ err, offline: isOffline(), stage: "upload" }));
  } finally {
    clearTimeout(timeout);
    unwireParent();
  }
}

export function toFriendlyError(
  err: unknown,
  status?: number,
  body?: unknown,
  rawText?: string,
  extra?: { stage?: ScanStage },
): ApiError {
  if (err instanceof ApiError) {
    if (extra?.stage && !err.stage) {
      return new ApiError(mapScanFailure({
        err,
        status: err.status ?? status,
        body,
        rawText,
        offline: isOffline(),
        stage: extra.stage,
      }), err.status ?? status);
    }
    return err;
  }
  return new ApiError(
    mapScanFailure({ err, status, body, rawText, offline: isOffline(), stage: extra?.stage }),
    status,
  );
}

export { SCAN_CLIENT_TIMEOUT_MS };

export function errorMessage(err: unknown): string {
  return toFriendlyError(err).message;
}

export function errorPresentation(err: unknown): { message: string; debug: string } {
  const mapped = toFriendlyError(err);
  return { message: mapped.message, debug: mapped.debug };
}
