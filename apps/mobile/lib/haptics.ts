import { Platform } from "react-native";

async function haptic() {
  if (Platform.OS === "web") return null;
  try {
    return await import("expo-haptics");
  } catch {
    return null;
  }
}

export async function tapLight() {
  const H = await haptic();
  await H?.impactAsync(H.ImpactFeedbackStyle.Light);
}

export async function tapMedium() {
  const H = await haptic();
  await H?.impactAsync(H.ImpactFeedbackStyle.Medium);
}

export async function tapSuccess() {
  const H = await haptic();
  await H?.notificationAsync(H.NotificationFeedbackType.Success);
}

export async function tapWarning() {
  const H = await haptic();
  await H?.notificationAsync(H.NotificationFeedbackType.Warning);
}
