import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function Layout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#0c0d10" },
          headerTintColor: "#d4b56a",
          headerTitleStyle: { color: "#f3efe4" },
          contentStyle: { backgroundColor: "#0c0d10" },
        }}
      >
        <Stack.Screen name="index" options={{ title: "TenCheck" }} />
        <Stack.Screen name="scan" options={{ title: "Capture" }} />
        <Stack.Screen name="result/[id]" options={{ title: "Result" }} />
        <Stack.Screen name="paywall" options={{ title: "Paywall" }} />
        <Stack.Screen name="settings" options={{ title: "Settings" }} />
        <Stack.Screen name="feedback" options={{ title: "Feedback" }} />
      </Stack>
    </>
  );
}
