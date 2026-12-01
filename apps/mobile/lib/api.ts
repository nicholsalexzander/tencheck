import Constants from "expo-constants";
import {
  friendlyNetworkError,
  resolveApiBaseUrl,
  type FriendlyErrorShape,
} from "@tencheck/shared";
import { loadOrCreateDeviceId } from "./storage";

const REQUEST_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly code: FriendlyErrorShape["code"];
  readonly retryable: boolean;
  readonly status?: number;

  constructor(shape: FriendlyErrorShape, status?: number) {
    super(shape.message);
    this.name = "ApiError";
    this.code = shape.code;
    this.retryable = shape.retryable;
    this.status = status;
  }
}

function extraApiUrl(): string | undefined {
  const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
  return extra?.apiBaseUrl;
}

export function apiBaseUrl(): string | null {
  return resolveApiBaseUrl([process.env.EXPO_PUBLIC_API_URL, extraApiUrl()]);
}

export function isPreviewMode(): boolean {
  return apiBaseUrl() === null;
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

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const base = apiBaseUrl();
  if (!base) {
    throw new ApiError(friendlyNetworkError(new Error("no api"), { offline: false }));
  }
  if (isOffline()) {
    throw new ApiError(friendlyNetworkError(new Error("offline"), { offline: true }));
  }

  const deviceId = await getDeviceId();
  const headers = new Headers(init.headers);
  headers.set("x-device-id", deviceId);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const parentAbort = init.signal;
  if (parentAbort) {
    if (parentAbort.aborted) controller.abort();
    else parentAbort.addEventListener("abort", () => controller.abort(), { once: true });
  }

  try {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    return res;
  } catch (err) {
    throw new ApiError(friendlyNetworkError(err, { offline: isOffline() }));
  } finally {
    clearTimeout(timeout);
  }
}

export function toFriendlyError(err: unknown, status?: number): ApiError {
  if (err instanceof ApiError) return err;
  return new ApiError(friendlyNetworkError(err, { status, offline: isOffline() }), status);
}

export function errorMessage(err: unknown): string {
  return toFriendlyError(err).message;
}
