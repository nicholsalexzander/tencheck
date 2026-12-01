import type { GraderId } from "@tencheck/shared";
import { Platform } from "react-native";
import { DEFAULT_GRADER_KEY, readDefaultGrader, writeDefaultGrader } from "./grader-prefs";
import type { LocalPlan, ScanPayload, StoredEvent, StoredFeedback } from "./types";

const memory = new Map<string, string>();

async function nativeStore() {
  return import("@react-native-async-storage/async-storage");
}

export async function storageGet(key: string): Promise<string | null> {
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      return localStorage.getItem(key);
    }
    const AsyncStorage = (await nativeStore()).default;
    return await AsyncStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

export async function storageSet(key: string, value: string): Promise<void> {
  memory.set(key, value);
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
      return;
    }
    const AsyncStorage = (await nativeStore()).default;
    await AsyncStorage.setItem(key, value);
  } catch {
    /* memory fallback */
  }
}

const KEYS = {
  onboarded: "tencheck.onboarded",
  scans: "tencheck.scans",
  events: "tencheck.events",
  feedback: "tencheck.feedback",
  plan: "tencheck.plan",
  device: "tencheck.device_id",
  defaultGrader: DEFAULT_GRADER_KEY,
} as const;

export async function isOnboarded(): Promise<boolean> {
  return (await storageGet(KEYS.onboarded)) === "1";
}

export async function setOnboarded(): Promise<void> {
  await storageSet(KEYS.onboarded, "1");
}

export async function loadScans(): Promise<ScanPayload[]> {
  const raw = await storageGet(KEYS.scans);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as ScanPayload[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveScans(scans: ScanPayload[]): Promise<void> {
  await storageSet(KEYS.scans, JSON.stringify(scans.slice(0, 40)));
}

export async function loadEvents(): Promise<StoredEvent[]> {
  const raw = await storageGet(KEYS.events);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as StoredEvent[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveEvents(events: StoredEvent[]): Promise<void> {
  await storageSet(KEYS.events, JSON.stringify(events.slice(0, 200)));
}

export async function loadFeedback(): Promise<StoredFeedback[]> {
  const raw = await storageGet(KEYS.feedback);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as StoredFeedback[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveFeedbackAll(rows: StoredFeedback[]): Promise<void> {
  await storageSet(KEYS.feedback, JSON.stringify(rows.slice(0, 100)));
}

export async function loadPlan(): Promise<LocalPlan> {
  const raw = await storageGet(KEYS.plan);
  if (raw === "monthly" || raw === "annual") return raw;
  return "free";
}

export async function savePlan(plan: LocalPlan): Promise<void> {
  await storageSet(KEYS.plan, plan);
}

export async function loadDefaultGrader(): Promise<GraderId> {
  return readDefaultGrader({ get: storageGet, set: storageSet });
}

export async function saveDefaultGrader(grader: GraderId): Promise<void> {
  await writeDefaultGrader({ get: storageGet, set: storageSet }, grader);
}

export async function loadOrCreateDeviceId(): Promise<string> {
  const existing = await storageGet(KEYS.device);
  if (existing) return existing;
  const id = `dev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  await storageSet(KEYS.device, id);
  try {
    if (Platform.OS !== "web") {
      const SecureStore = await import("expo-secure-store");
      const fromSecure = await SecureStore.getItemAsync(KEYS.device);
      if (fromSecure) {
        await storageSet(KEYS.device, fromSecure);
        return fromSecure;
      }
      await SecureStore.setItemAsync(KEYS.device, id);
    }
  } catch {
    /* web / unavailable */
  }
  return id;
}
