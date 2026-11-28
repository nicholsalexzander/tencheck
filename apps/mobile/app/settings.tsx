import { APP_VERSION, DISCLAIMER, MOCK_PAYMENTS_LABEL, PREVIEW_GRADE_LABEL } from "@tencheck/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { BackRow, Banner, Group, Row, Screen } from "../components/ui";
import { apiBaseUrl, isPreviewMode } from "../lib/api";
import { getEntitlement } from "../lib/scan";
import { remainingLabel } from "../lib/ids";
import { color, type } from "../lib/theme";

export default function Settings() {
  const router = useRouter();
  const preview = isPreviewMode();
  const [scansLine, setScansLine] = useState("…");

  useEffect(() => {
    void getEntitlement().then((e) => {
      setScansLine(e.paid ? "TenCheck+ preview" : remainingLabel(e.scansRemaining, e.paid));
    });
  }, []);

  return (
    <Screen padded={false}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <BackRow title="Settings" />
        {preview ? <Banner>{PREVIEW_GRADE_LABEL}</Banner> : null}

        <Group title="Account">
          <Row label="Plan" value={scansLine} />
          <Row label="Vault" onPress={() => router.push("/vault")} />
          <Row label="Paywall" value={MOCK_PAYMENTS_LABEL} onPress={() => router.push("/paywall")} last />
        </Group>

        <Group title="Support">
          <Row label="Send feedback" onPress={() => router.push("/feedback")} />
          <Row label="Disclaimer" value="Required on results" last />
        </Group>

        <Group title="About">
          <Row label="TenCheck" value={APP_VERSION} />
          <Row label="API" value={preview ? "Preview mode" : apiBaseUrl() ?? "—"} last />
        </Group>

        <Text style={styles.disc}>{DISCLAIMER}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingBottom: 40, gap: 20 },
  disc: { ...type.caption, color: color.textTertiary, paddingHorizontal: 4 },
});
