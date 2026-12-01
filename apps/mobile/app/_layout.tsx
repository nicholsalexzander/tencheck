import "react-native-gesture-handler";
import { useFonts } from "expo-font";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AndroidBlurTargetProvider } from "../lib/android-blur";
import { ensureNightvaultFonts, nativeFontMap } from "../lib/fonts";
import { readShotRoute } from "../lib/shot-nav";
import { registerVaultBackgroundRefresh } from "../lib/vault-background";
import { refreshVaultIfStale } from "../lib/vault/client";
import { color } from "../lib/theme";

void SplashScreen.preventAutoHideAsync();

export default function Layout() {
  const [loaded, fontError] = useFonts(nativeFontMap);
  const ready = loaded || !!fontError;

  useEffect(() => {
    if (!ready) return;
    ensureNightvaultFonts();
    const shotRoute = process.env.EXPO_PUBLIC_SHOT === "1" ? readShotRoute() : undefined;
    // Keep native splash up long enough for ios-sim-screens.sh to poll a non-black
    // frame (~6s) without landing on Home. Route shots skip the hold.
    const delay = process.env.EXPO_PUBLIC_SHOT === "1" && !shotRoute ? 8000 : 0;
    const timer = setTimeout(() => {
      void SplashScreen.hideAsync();
      if (shotRoute) {
        setTimeout(() => router.replace(shotRoute as never), 250);
      }
    }, delay);
    void refreshVaultIfStale();
    void registerVaultBackgroundRefresh();
    return () => clearTimeout(timer);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: color.bg }}>
      <AndroidBlurTargetProvider>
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
            <Stack.Screen name="result/[id]" options={{ animation: "fade" }} />
            <Stack.Screen name="compare/[id]" options={{ animation: "fade" }} />
            <Stack.Screen name="vault/index" />
            <Stack.Screen name="vault/[id]" />
            <Stack.Screen name="markets" />
            <Stack.Screen name="paywall" options={{ animation: "slide_from_bottom" }} />
            <Stack.Screen name="settings" />
            <Stack.Screen name="feedback" />
            <Stack.Screen name="splash" />
          </Stack>
        </SafeAreaProvider>
      </AndroidBlurTargetProvider>
    </GestureHandlerRootView>
  );
}
