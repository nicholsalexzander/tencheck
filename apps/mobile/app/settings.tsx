import {
  APP_VERSION,
  DISCLAIMER,
  MOCK_PAYMENTS_LABEL,
  PREVIEW_GRADE_LABEL,
  type GraderId,
} from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Aurora } from "../components/Aurora";
import { GraderPicker } from "../components/GraderPicker";
import { TabBar } from "../components/TabBar";
import { useTabBarMetrics } from "../lib/insets";
import { BackRow, Banner, Button, Disclaimer, Group, PreviewChip, Row, Screen } from "../components/ui";
import { apiBaseUrl, isPreviewMode } from "../lib/api";
import { displayEntitlement } from "../lib/entitlement-view";
import { remainingLabel } from "../lib/ids";
import { getDefaultGrader, getEntitlement, setPreferredGrader } from "../lib/scan";
import { useShotMode } from "../lib/shot";
import { color, fontFamily, type } from "../lib/theme";
import { getVaultService } from "../lib/vault/client";
import { shareVaultJson } from "../lib/vault/share";

export default function Settings() {
  const router = useRouter();
  const shot = useShotMode();
  const preview = isPreviewMode() || shot;
  const { scrollPad } = useTabBarMetrics();
  const [scansLine, setScansLine] = useState(() => {
    const seeded = displayEntitlement({ shot });
    return seeded ? remainingLabel(seeded.scansRemaining, seeded.paid) : "…";
  });
  const [grader, setGrader] = useState<GraderId>("PSA");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importNote, setImportNote] = useState<string | null>(null);

  useEffect(() => {
    void getDefaultGrader().then(setGrader);
    const seeded = displayEntitlement({ shot });
    if (seeded) {
      setScansLine(remainingLabel(seeded.scansRemaining, seeded.paid));
      return;
    }
    void getEntitlement().then((e) => {
      setScansLine(e.paid ? "TenCheck+ preview" : remainingLabel(e.scansRemaining, e.paid));
    });
  }, [shot]);

  async function pickGrader(next: GraderId) {
    setGrader(next);
    await setPreferredGrader(next);
  }

  async function exportJson() {
    const vault = await getVaultService();
    const result = await vault.exportVault({ includePhotos: false });
    await shareVaultJson(result.json);
  }

  async function importJson() {
    try {
      const vault = await getVaultService();
      const parsed = JSON.parse(importText) as unknown;
      const result = await vault.importVault(parsed);
      setImportNote(`Imported ${result.added} added, ${result.updated} updated, ${result.skipped} skipped.`);
      setImportOpen(false);
      setImportText("");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not import";
      if (Platform.OS === "web") setImportNote(message);
      else Alert.alert("Import failed", message);
    }
  }

  return (
    <Screen padded={false} style={{ paddingBottom: 0 }}>
      <Aurora variant="home" />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: scrollPad }]}>
        <BackRow title="Settings" href="/" />
        {preview ? <PreviewChip>{PREVIEW_GRADE_LABEL}</PreviewChip> : null}

        <Group title="Default grader">
          <View style={{ padding: 14, gap: 8 }}>
            <Text style={styles.hint}>
              Used for every new scan. Change it here or on the capture screen before you shoot.
            </Text>
            <GraderPicker value={grader} onChange={(g) => void pickGrader(g)} />
          </View>
        </Group>

        <Group title="Account">
          <Row label="Plan" value={scansLine} />
          <Row label="Vault" onPress={() => router.push("/vault")} />
          <Row label="Paywall" value={MOCK_PAYMENTS_LABEL} onPress={() => router.push("/paywall")} last />
        </Group>

        <Group title="Vault data">
          <Row label="Export JSON" onPress={() => void exportJson()} />
          <Row label="Import JSON" onPress={() => setImportOpen((v) => !v)} last />
        </Group>
        {importOpen ? (
          <View style={styles.importBox}>
            <TextInput
              style={styles.area}
              multiline
              placeholder="Paste vault JSON"
              placeholderTextColor={color.faint}
              value={importText}
              onChangeText={setImportText}
            />
            <Button label="Import" onPress={() => void importJson()} />
          </View>
        ) : null}
        {importNote ? <Banner tone="success">{importNote}</Banner> : null}

        <Group title="Support">
          <Row label="Send feedback" onPress={() => router.push("/feedback")} />
          <Row label="Disclaimer" value="Required on results" last />
        </Group>

        <Group title="About">
          <Row label="TenCheck" value={APP_VERSION} />
          <Row label="API" value={preview ? "Preview mode" : apiBaseUrl() ?? "—"} last />
        </Group>

        <Pressable onPress={() => router.push("/markets")}>
          <Text style={styles.link}>Sample price catalog</Text>
        </Pressable>
        <Disclaimer>{DISCLAIMER}</Disclaimer>
      </ScrollView>
      <TabBar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, gap: 16 },
  hint: { ...type.caption, color: color.muted },
  importBox: { gap: 10 },
  area: {
    minHeight: 120,
    borderColor: color.stroke,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    color: color.text,
    fontFamily,
    textAlignVertical: "top",
    backgroundColor: color.surface,
  },
  link: { color: color.mint, fontFamily, fontSize: 14, fontWeight: "600", textAlign: "center" },
});
