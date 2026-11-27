import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";

const DEVICE_KEY = "tencheck_device_id";

export function apiBaseUrl(): string {
  const extra = Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined;
  return process.env.EXPO_PUBLIC_API_URL || extra?.apiBaseUrl || "http://localhost:3000";
}

export async function getDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  await SecureStore.setItemAsync(DEVICE_KEY, id);
  return id;
}

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const deviceId = await getDeviceId();
  const headers = new Headers(init.headers);
  headers.set("x-device-id", deviceId);
  return fetch(`${apiBaseUrl()}${path}`, { ...init, headers });
}
