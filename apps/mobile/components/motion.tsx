import { type ReactNode, useEffect, useState } from "react";
import { Text } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp } from "react-native-reanimated";
import { formatMoneyParts } from "../lib/ids";
import { color, fontFamily, type } from "../lib/theme";

export function MoneyHero({
  value,
  freeze,
}: {
  value: number;
  freeze?: boolean;
}) {
  const [shown, setShown] = useState(freeze ? value : 0);

  useEffect(() => {
    if (freeze) {
      setShown(value);
      return;
    }
    const start = Date.now();
    const from = 0;
    const duration = 700;
    let raf = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setShown(from + (value - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, freeze]);

  const money = formatMoneyParts(Math.round(shown));
  return (
    <Text style={type.display}>
      {money.whole}
      <Text style={{ color: color.muted, fontSize: 30, letterSpacing: -1, fontFamily }}>{money.cents}</Text>
    </Text>
  );
}

export function Entering({
  index = 0,
  freeze,
  children,
}: {
  index?: number;
  freeze?: boolean;
  children: ReactNode;
}) {
  if (freeze) return <>{children}</>;
  return (
    <Animated.View entering={FadeInDown.duration(320).delay(index * 45)}>
      {children}
    </Animated.View>
  );
}

export function Reveal({ freeze, children }: { freeze?: boolean; children: ReactNode }) {
  if (freeze) return <>{children}</>;
  return <Animated.View entering={FadeIn.duration(420)}>{children}</Animated.View>;
}

export function ToastEnter({ freeze, children }: { freeze?: boolean; children: ReactNode }) {
  if (freeze) return <>{children}</>;
  return <Animated.View entering={FadeInUp.duration(240)}>{children}</Animated.View>;
}
