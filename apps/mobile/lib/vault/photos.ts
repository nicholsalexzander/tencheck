import type { PhotoStore, VaultPhotos } from "@tencheck/shared";
import { Platform } from "react-native";
import { readUriBytes } from "../bytes";

const DIR_NAME = "tencheck-vault";

async function nativeFs() {
  return import("expo-file-system/legacy");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Copy scan photos into the app document directory so they survive cache clears.
 * No network. No cloud.
 */
export class DocumentPhotoStore implements PhotoStore {
  async persist(itemId: string, photos: VaultPhotos): Promise<VaultPhotos> {
    if (Platform.OS === "web") return photos;
    return {
      frontUri: await this.copy(itemId, "front", photos.frontUri),
      backUri: await this.copy(itemId, "back", photos.backUri),
    };
  }

  async read(uri: string): Promise<Uint8Array | null> {
    if (!uri || uri.startsWith("http")) return null;
    try {
      return await readUriBytes(uri);
    } catch {
      return null;
    }
  }

  async write(uri: string, bytes: Uint8Array): Promise<void> {
    if (Platform.OS === "web") return;
    const FileSystem = await nativeFs();
    await FileSystem.writeAsStringAsync(uri, bytesToBase64(bytes), {
      encoding: FileSystem.EncodingType.Base64,
    });
  }

  private async copy(itemId: string, side: "front" | "back", uri: string | null): Promise<string | null> {
    if (!uri) return null;
    try {
      const FileSystem = await nativeFs();
      const root = FileSystem.documentDirectory;
      if (!root) return uri;
      const dir = `${root}${DIR_NAME}`;
      const info = await FileSystem.getInfoAsync(dir);
      if (!info.exists) await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      const dest = `${dir}/${itemId}-${side}.jpg`;
      if (uri === dest) return dest;
      const destInfo = await FileSystem.getInfoAsync(dest);
      if (destInfo.exists) await FileSystem.deleteAsync(dest, { idempotent: true });
      await FileSystem.copyAsync({ from: uri, to: dest });
      return dest;
    } catch {
      return uri;
    }
  }
}
