import { APP_VERSION, FEEDBACK_CATEGORIES } from "@tencheck/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { api } from "../lib/api";

const LABELS: Record<(typeof FEEDBACK_CATEGORIES)[number], string> = {
  bug: "Bug",
  idea: "Idea",
  grading_wrong: "Grading wrong",
  other: "Other",
};

export default function FeedbackScreen() {
  const { scan_id } = useLocalSearchParams<{ scan_id?: string }>();
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number] | "">("");
  const [scanId, setScanId] = useState(typeof scan_id === "string" ? scan_id : "");
  const [status, setStatus] = useState<string | null>(null);
  const platform = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";

  async function submit() {
    const res = await api("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message,
        category: category || null,
        scan_id: scanId || null,
        app_version: APP_VERSION,
        platform,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatus(json.error ?? "Could not send feedback");
      return;
    }
    setMessage("");
    setStatus("Saved in our database. No email is collected.");
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.kicker}>FEEDBACK</Text>
      <Text style={styles.h1}>What should we know?</Text>
      <Text style={styles.lede}>Stored in our feedback table. No email, no outside support tool.</Text>
      <TextInput
        style={styles.area}
        multiline
        placeholder="What happened?"
        placeholderTextColor="#9a9486"
        value={message}
        onChangeText={setMessage}
      />
      <View style={styles.row}>
        {FEEDBACK_CATEGORIES.map((id) => (
          <Pressable
            key={id}
            onPress={() => setCategory(category === id ? "" : id)}
            style={[styles.chip, category === id && styles.chipOn]}
          >
            <Text style={styles.chipText}>{LABELS[id]}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        style={styles.input}
        placeholder="Optional scan id"
        placeholderTextColor="#9a9486"
        value={scanId}
        onChangeText={setScanId}
      />
      <Text style={styles.tiny}>
        App version {APP_VERSION} · platform {platform}
      </Text>
      <Pressable style={styles.btn} onPress={() => void submit()}>
        <Text style={styles.btnText}>Submit feedback</Text>
      </Pressable>
      {status ? <Text style={styles.lede}>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#0c0d10", padding: 20, gap: 12 },
  kicker: { color: "#d4b56a", letterSpacing: 2 },
  h1: { color: "#f3efe4", fontSize: 32, fontFamily: "Georgia" },
  lede: { color: "#9a9486", lineHeight: 22 },
  tiny: { color: "#9a9486", fontSize: 12 },
  area: {
    minHeight: 120,
    borderColor: "#2c303a",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    color: "#f3efe4",
    textAlignVertical: "top",
  },
  input: {
    borderColor: "#2c303a",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    color: "#f3efe4",
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderColor: "#2c303a", borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 },
  chipOn: { borderColor: "#d4b56a" },
  chipText: { color: "#f3efe4" },
  btn: {
    backgroundColor: "#d4b56a",
    padding: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  btnText: { color: "#1a1408", fontWeight: "700" },
});
