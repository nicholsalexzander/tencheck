import { APP_VERSION } from "@tencheck/shared";

const KEY = "tencheck_device_id";

export function getDeviceId(): string {
  if (typeof window === "undefined") return "anonymous-web";
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}

export function deviceHeaders(): HeadersInit {
  return { "x-device-id": getDeviceId(), "x-app-version": APP_VERSION };
}
