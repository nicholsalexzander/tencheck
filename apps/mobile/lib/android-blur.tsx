import { BlurTargetView } from "expo-blur";
import {
  createContext,
  useContext,
  useRef,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from "react";
import { Platform, View, type ViewStyle } from "react-native";

export type AndroidBlurTargetRef = RefObject<ComponentRef<typeof View> | null>;

const AndroidBlurTargetContext = createContext<AndroidBlurTargetRef | null>(null);

/** dimezisBlurView is a no-op on Android without a BlurTargetView ref (SDK 55+). */
export const androidBlurMethod = Platform.OS === "android" ? "dimezisBlurView" : undefined;

export function AndroidBlurTargetProvider({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View> | null>(null);
  return <AndroidBlurTargetContext.Provider value={ref}>{children}</AndroidBlurTargetContext.Provider>;
}

export function useAndroidBlurTarget(): AndroidBlurTargetRef | null {
  return useContext(AndroidBlurTargetContext);
}

export function AndroidBlurBackdrop({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  const ref = useAndroidBlurTarget();
  if (Platform.OS === "android" && ref) {
    return (
      <BlurTargetView ref={ref} style={style} pointerEvents="none">
        {children}
      </BlurTargetView>
    );
  }
  return (
    <View style={style} pointerEvents="none">
      {children}
    </View>
  );
}
