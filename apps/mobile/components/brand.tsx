import { useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { color, fontFamily } from "../lib/theme";

/** Slab Ten mark — paths from the chosen Nightvault icon (viewBox 1024). */
export function SlabTenMark({ size = 72 }: { size?: number }) {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = raw.length > 0 ? raw : "st";
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" fill="none">
      <Defs>
        <LinearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#243056" />
          <Stop offset="0.42" stopColor="#151C36" />
          <Stop offset="1" stopColor="#0A1022" />
        </LinearGradient>
        <LinearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#A6FFE0" />
          <Stop offset="0.48" stopColor="#3DF5B5" />
          <Stop offset="1" stopColor="#8F7CFF" />
        </LinearGradient>
        <LinearGradient id={`${id}-sheen`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.16} />
          <Stop offset="0.18" stopColor="#FFFFFF" stopOpacity={0.04} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={`${id}-bar`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7CFFD4" />
          <Stop offset="1" stopColor="#2EE3A5" />
        </LinearGradient>
        <LinearGradient id={`${id}-holo`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#1B1640" />
          <Stop offset="0.38" stopColor="#12203A" />
          <Stop offset="0.62" stopColor="#16382E" />
          <Stop offset="1" stopColor="#101828" />
        </LinearGradient>
        <RadialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#3DF5B5" stopOpacity={0.22} />
          <Stop offset="1" stopColor="#3DF5B5" stopOpacity={0} />
        </RadialGradient>
        <ClipPath id={`${id}-window`}>
          <Rect x={268} y={210} width={488} height={640} rx={28} />
        </ClipPath>
      </Defs>
      <Ellipse cx={512} cy={540} rx={300} ry={360} fill="#3DF5B5" opacity={0.1} />
      <Rect x={214} y={118} width={596} height={788} rx={58} fill={`url(#${id}-body)`} stroke={`url(#${id}-edge)`} strokeWidth={6} />
      <Rect x={214} y={118} width={596} height={788} rx={58} fill={`url(#${id}-sheen)`} />
      <Rect x={238} y={142} width={548} height={740} rx={44} fill="#070B18" opacity={0.28} />
      <Rect x={268} y={210} width={488} height={640} rx={28} fill={`url(#${id}-holo)`} />
      <Rect
        x={268}
        y={210}
        width={488}
        height={640}
        rx={28}
        fill="none"
        stroke="#3DF5B5"
        strokeOpacity={0.32}
        strokeWidth={3.5}
      />
      <G clipPath={`url(#${id}-window)`}>
        <Path d="M268 210 L756 210 L268 400 Z" fill="#FFFFFF" opacity={0.055} />
        <Circle cx={640} cy={360} r={190} fill="#8F7CFF" opacity={0.12} />
        <Circle cx={330} cy={720} r={170} fill="#3DF5B5" opacity={0.12} />
        <Rect x={292} y={234} width={440} height={592} rx={18} fill="none" stroke="#F3F6FF" strokeOpacity={0.16} strokeWidth={3} />
      </G>
      <G transform="translate(512 168)">
        <Rect x={-72} y={-28} width={144} height={56} rx={12} fill={`url(#${id}-bar)`} />
        <Rect x={-72} y={-28} width={144} height={26} rx={12} fill="#FFFFFF" opacity={0.16} />
        <Path
          d="M -18 2 L -6 14 L 22 -12"
          fill="none"
          stroke="#03140D"
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </G>
      <Ellipse cx={512} cy={548} rx={220} ry={160} fill={`url(#${id}-glow)`} />
      <SvgText
        x={506}
        y={568}
        textAnchor="middle"
        alignmentBaseline="middle"
        fontFamily={fontFamily}
        fontWeight="600"
        fontSize={360}
        letterSpacing={-12}
        fill="#3DF5B5"
      >
        10
      </SvgText>
    </Svg>
  );
}

export const SPLASH_TAGLINE = "AI CARD PRE-GRADER";

export function Wordmark({
  markSize = 40,
  titleSize = 28,
  tagline = false,
}: {
  markSize?: number;
  titleSize?: number;
  tagline?: boolean;
}) {
  return (
    <View style={styles.wordmark} accessibilityRole="image" accessibilityLabel="TenCheck">
      <View style={styles.lockup}>
        <SlabTenMark size={markSize} />
        <Text style={[styles.word, { fontSize: titleSize, lineHeight: titleSize + 4 }]}>
          <Text style={{ color: color.text }}>Ten</Text>
          <Text style={{ color: color.mint }}>Check</Text>
        </Text>
      </View>
      {tagline ? <Text style={styles.tagline}>{SPLASH_TAGLINE}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wordmark: { gap: 8 },
  lockup: { flexDirection: "row", alignItems: "center", gap: 12 },
  word: { fontFamily, fontWeight: "600", letterSpacing: -1.2 },
  tagline: {
    fontFamily,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: "500",
    letterSpacing: 2.6,
    color: color.muted,
  },
});
