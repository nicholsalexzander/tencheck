import { APP_VERSION, FEEDBACK_CATEGORIES } from "@tencheck/shared";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Aurora } from "../components/Aurora";
import { BackRow, Banner, Button, ErrorCard, Screen } from "../components/ui";
import { errorPresentation } from "../lib/api";
import { tapSuccess } from "../lib/haptics";
import { submitFeedback } from "../lib/scan";
import { color, fontFamily, radius, type } from "../lib/theme";

const LABELS: Record<(typeof FEEDBACK_CATEGORIES)[number], string> = {
  bug: "Bug",
  feature: "Feature",
  billing: "Billing",
  other: "Other",
};

export default function FeedbackScreen() {
  const router = useRouter();
  const { scan_id } = useLocalSearchParams<{ scan_id?: string }>();
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number] | "">("");
  const [scanId, setScanId] = useState(typeof scan_id === "string" ? scan_id : "");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; debug: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const platform = Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await submitFeedback({ message, category, scanId, platform });
      await tapSuccess();
      setMessage("");
      setStatus("Saved. No email is collected.");
      setTimeout(() => router.back(), 900);
    } catch (err) {
      setError(errorPresentation(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Aurora variant="home" />
      <BackRow title="Feedback" />
      <Text style={styles.title}>What should we know?</Text>
      <Text style={type.body}>Stored in our feedback table. No email, no outside support tool.</Text>
      <TextInput
        style={styles.area}
        multiline
        placeholder="What happened?"
        placeholderTextColor={color.textTertiary}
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
        placeholderTextColor={color.textTertiary}
        value={scanId}
        onChangeText={setScanId}
      />
      <Text style={styles.tiny}>
        App version {APP_VERSION} · platform {platform}
      </Text>
      <Button label="Submit feedback" loading={busy} disabled={!message.trim()} onPress={() => void submit()} />
      {status ? <Banner tone="success">{status}</Banner> : null}
      {error ? <ErrorCard message={error.message} debug={error.debug} onRetry={() => void submit()} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...type.title, marginBottom: 4 },
  area: {
    minHeight: 120,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    color: color.text,
    fontFamily,
    textAlignVertical: "top",
    backgroundColor: color.bgCard,
  },
  input: {
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    color: color.text,
    fontFamily,
    backgroundColor: color.bgCard,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  chipOn: { borderColor: color.accent, backgroundColor: color.accentDim },
  chipText: { color: color.text, fontFamily, fontWeight: "600" },
  tiny: { ...type.caption },
});
