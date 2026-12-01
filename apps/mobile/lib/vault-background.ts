import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

/**
 * Daily vault refresh.
 *
 * Guaranteed path: `refreshIfStale` on app open (see `_layout.tsx`).
 *
 * Best-effort background path: `expo-background-task` + `expo-task-manager`.
 * That works on a bare / prebuild native binary without EAS. It does not
 * require Expo cloud services. It does not run on web. It typically does
 * not run in Expo Go or the iOS simulator (`BackgroundTaskStatus.Restricted`,
 * or the BGTaskScheduler identifier is missing until prebuild).
 *
 * `minimumInterval` is 24 hours. The OS may delay the task; app-open
 * refresh is the source of truth. At most one snapshot per local calendar
 * day, so a late background run is still idempotent.
 */
export const VAULT_REFRESH_TASK = "tencheck-vault-refresh";

export type VaultBackgroundStatus = {
  defined: boolean;
  registered: boolean;
  available: boolean;
  reason: string;
};

let defined = false;

export function defineVaultBackgroundTask() {
  if (defined || Platform.OS === "web") return;
  if (typeof TaskManager.defineTask !== "function") return;
  try {
    TaskManager.defineTask(VAULT_REFRESH_TASK, async () => {
      try {
        const { refreshVaultIfStale } = await import("./vault/client");
        await refreshVaultIfStale(new Date());
        return BackgroundTask.BackgroundTaskResult.Success;
      } catch {
        return BackgroundTask.BackgroundTaskResult.Failed;
      }
    });
    defined = true;
  } catch {
    defined = false;
  }
}

defineVaultBackgroundTask();

export async function registerVaultBackgroundRefresh(): Promise<VaultBackgroundStatus> {
  if (Platform.OS === "web") {
    return {
      defined: false,
      registered: false,
      available: false,
      reason: "Background refresh is unavailable on web. Vault values refresh on app open.",
    };
  }
  defineVaultBackgroundTask();
  if (!defined) {
    return {
      defined: false,
      registered: false,
      available: false,
      reason:
        "expo-background-task is not available in this runtime (Expo Go / missing native module). Vault values refresh on app open. A prebuild/bare binary does not need EAS.",
    };
  }
  try {
    const status = await BackgroundTask.getStatusAsync();
    const available = status === BackgroundTask.BackgroundTaskStatus.Available;
    if (!available) {
      return {
        defined: true,
        registered: false,
        available: false,
        reason:
          "Background tasks are restricted (simulator, Expo Go, or OS policy). Vault values refresh on app open.",
      };
    }
    const already = await TaskManager.isTaskRegisteredAsync(VAULT_REFRESH_TASK);
    if (!already) {
      await BackgroundTask.registerTaskAsync(VAULT_REFRESH_TASK, {
        minimumInterval: 60 * 24,
      });
    }
    return {
      defined: true,
      registered: true,
      available: true,
      reason: "Background refresh registered (OS may delay). App-open refresh remains the guaranteed path.",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return {
      defined,
      registered: false,
      available: false,
      reason: `Background refresh could not register (${message}). Vault values refresh on app open.`,
    };
  }
}
