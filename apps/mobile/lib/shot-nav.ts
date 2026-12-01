import { Platform, Settings } from "react-native";

/** Written by the simulator screenshot script via `defaults write com.tencheck.app shotRoute`. */
export function readShotRoute(): string | undefined {
  if (Platform.OS !== "ios") return undefined;
  try {
    const value = Settings.get("shotRoute");
    return typeof value === "string" && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}
