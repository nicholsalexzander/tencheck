import { DISCLAIMER, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import * as Sharing from "expo-sharing";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { api, apiBaseUrl } from "../../lib/api";

type Payload = {
  id: string;
  grade: { low: number; high: number; confidence: number };
  limiting_factor: string;
  photo_quality: string[];
  model_version: string;
  cost_usd: number;
  estimate: {
    reshoot_required: boolean;
    subgrades: Record<string, { score: number; evidence: string }>;
  };
  card: { cardName: string; raw: number; grade9: number; grade10: number };
  verdict: {
    kind: string;
    label: string;
    reason: string;
    expectedNetUsd: number;
    fee: { tier: { name: string; feeUsd: number } };
    shipping: { estimateUsd: number; label: string };
    netAtLowUsd: number;
    netAtHighUsd: number;
  };
  share_image_url: string;
};

function money(n: number) {
  return `$${n.toFixed(2)}`;
}

export default function ResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await api(`/api/scans/${id}`);
      if (!res.ok) {
        setError("Could not load scan. Check EXPO_PUBLIC_API_URL.");
        return;
      }
      setData((await res.json()) as Payload);
    })();
  }, [id]);

  if (error) return <Text style={styles.banner}>{error}</Text>;
  if (!data) return <Text style={styles.lede}>Loading…</Text>;

  const shareUrl = `${apiBaseUrl()}${data.share_image_url}`;

  return (
    <ScrollView style={styles.wrap} contentContainerStyle={{ padding: 20, paddingBottom: 48 }}>
      <Text style={styles.kicker}>{DISCLAIMER}</Text>
      <Text style={styles.h1}>
        {data.grade.low}–{data.grade.high}
      </Text>
      <Text style={styles.gold}>{Math.round(data.grade.confidence * 100)}% confidence</Text>
      <Text style={styles.lede}>
        {data.card.cardName}. Limiting factor: {data.limiting_factor}. Never a single guaranteed number.
      </Text>
      <Text style={styles.banner}>{SAMPLE_PRICES_LABEL}</Text>
      {data.estimate.reshoot_required ? (
        <Pressable style={styles.btn} onPress={() => router.push("/scan")}>
          <Text style={styles.btnText}>Reshoot required — recapture</Text>
        </Pressable>
      ) : null}

      <Text style={styles.h2}>Subgrades</Text>
      {Object.entries(data.estimate.subgrades).map(([name, sub]) => (
        <Text key={name} style={styles.lede}>
          {name} {sub.score} — {sub.evidence}
        </Text>
      ))}

      <Text style={styles.h2}>Sample values</Text>
      <Text style={styles.lede}>
        Raw {money(data.card.raw)} · 9 {money(data.card.grade9)} · 10 {money(data.card.grade10)}
      </Text>

      <Text style={styles.h2}>{data.verdict.label}</Text>
      <Text style={styles.lede}>{data.verdict.reason}</Text>
      <Text style={styles.lede}>
        {data.verdict.fee.tier.name} {money(data.verdict.fee.tier.feeUsd)} · {data.verdict.shipping.label}{" "}
        {money(data.verdict.shipping.estimateUsd)}
      </Text>
      <Text style={styles.lede}>
        Expected net {money(data.verdict.expectedNetUsd)} (low {money(data.verdict.netAtLowUsd)} / high{" "}
        {money(data.verdict.netAtHighUsd)})
      </Text>
      <Text style={styles.tiny}>
        model {data.model_version} · cost ${data.cost_usd.toFixed(4)}
      </Text>
      {data.photo_quality.length ? (
        <Text style={styles.tiny}>Photo flags: {data.photo_quality.join(", ")}</Text>
      ) : null}

      <Image source={{ uri: shareUrl }} style={styles.share} />
      <Pressable
        style={styles.btn}
        onPress={async () => {
          await api(`/api/scans/${data.id}/share`, { method: "POST" });
          if (await Sharing.isAvailableAsync()) {
            await Sharing.shareAsync(shareUrl);
          }
        }}
      >
        <Text style={styles.btnText}>Share card</Text>
      </Pressable>
      <Link href={`/feedback?scan_id=${data.id}`} style={styles.gold}>
        Send feedback on this scan
      </Link>
      <Link href="/paywall" style={styles.gold}>
        Preview paywall
      </Link>
      <Link href="/settings" style={styles.gold}>
        Settings
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0c0d10" },
  kicker: { color: "#9a9486", fontSize: 12, marginBottom: 8 },
  h1: { color: "#f3efe4", fontSize: 56, fontFamily: "Georgia" },
  h2: { color: "#f3efe4", fontSize: 22, marginTop: 18, fontFamily: "Georgia" },
  gold: { color: "#d4b56a", marginTop: 4 },
  lede: { color: "#9a9486", marginTop: 6, lineHeight: 22 },
  tiny: { color: "#9a9486", marginTop: 8, fontSize: 12 },
  banner: {
    color: "#d4b56a",
    borderColor: "#8d7340",
    borderWidth: 1,
    padding: 10,
    borderRadius: 10,
    marginTop: 12,
  },
  share: { width: "100%", aspectRatio: 9 / 16, borderRadius: 16, marginTop: 16, backgroundColor: "#171920" },
  btn: {
    backgroundColor: "#d4b56a",
    padding: 14,
    borderRadius: 999,
    alignItems: "center",
    marginTop: 16,
  },
  btnText: { color: "#1a1408", fontWeight: "700" },
});
