import { Platform } from "react-native";

function fromBase64(b64: string): Uint8Array {
  const atobFn = globalThis.atob;
  if (typeof atobFn === "function") {
    const binary = atobFn(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  }
  const BufferMaybe = (globalThis as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer;
  if (BufferMaybe) return new Uint8Array(BufferMaybe.from(b64, "base64"));
  throw new Error("Could not decode photo data.");
}

export async function readUriBytes(uri: string): Promise<Uint8Array> {
  try {
    const res = await fetch(uri);
    if (res.ok) return new Uint8Array(await res.arrayBuffer());
  } catch {
    /* native file URIs sometimes need the filesystem fallback */
  }

  if (Platform.OS === "web") {
    throw new Error("Could not read that photo. Try capturing again.");
  }

  const FileSystem = await import("expo-file-system/legacy");
  const b64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return fromBase64(b64);
}
