import { Platform, Share } from "react-native";

export async function shareVaultJson(json: string) {
  try {
    if (Platform.OS !== "web") {
      const FileSystem = await import("expo-file-system/legacy");
      const Sharing = await import("expo-sharing");
      const dir = FileSystem.cacheDirectory;
      if (dir && (await Sharing.isAvailableAsync())) {
        const path = `${dir}tencheck-vault.json`;
        await FileSystem.writeAsStringAsync(path, json);
        await Sharing.shareAsync(path, {
          mimeType: "application/json",
          dialogTitle: "Export Vault",
          UTI: "public.json",
        });
        return;
      }
    }
  } catch {
    /* fall through to the system share sheet */
  }
  await Share.share({ message: json, title: "TenCheck Vault" });
}
