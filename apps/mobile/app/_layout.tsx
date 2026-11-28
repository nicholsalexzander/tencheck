import "react-native-gesture-handler";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ensureNightvaultFonts } from "../lib/fonts";
import { registerVaultBackgroundRefresh } from "../lib/vault-background";
import { refreshVaultIfStale } from "../lib/vault/client";
import { color } from "../lib/theme";

export default function Layout() {
  useEffect(() => {
    ensureNightvaultFonts();
    void refreshVaultIfStale();
    void registerVaultBackgroundRefresh();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: color.bg },
            animation: "fade",
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
          <Stack.Screen name="scan" options={{ animation: "slide_from_bottom", presentation: "fullScreenModal" }} />
          <Stack.Screen name="grading" options={{ gestureEnabled: false }} />
          <Stack.Screen name="result/[id]" />
          <Stack.Screen name="compare/[id]" />
          <Stack.Screen name="vault/index" />
          <Stack.Screen name="vault/[id]" />
          <Stack.Screen name="markets" />
          <Stack.Screen name="paywall" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="feedback" />
        </Stack>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
