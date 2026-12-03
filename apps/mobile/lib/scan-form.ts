import type { ScanUploadPart } from "./scan-photos";

export const SCAN_JPEG_TYPE = "image/jpeg";

type BytesReader = (uri: string) => Promise<Uint8Array>;

function asUint8(data: Uint8Array | ArrayBuffer): Uint8Array<ArrayBuffer> {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

/**
 * Expo SDK 58 fetch (convertFormDataAsync) accepts Blob, File, or objects
 * with bytes(). It throws "Unsupported FormDataPart implementation" for the
 * React Native `{ uri, name, type }` shape.
 */
export function isExpoFetchFormPart(value: unknown): boolean {
  if (typeof Blob !== "undefined" && value instanceof Blob) return true;
  if (typeof File !== "undefined" && value instanceof File) return true;
  if (!value || typeof value !== "object") return false;
  const rec = value as { bytes?: unknown; arrayBuffer?: unknown; uri?: unknown };
  if (typeof rec.bytes === "function") return true;
  if (typeof rec.arrayBuffer === "function") return true;
  return false;
}

export function isReactNativeUriFormPart(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (isExpoFetchFormPart(value)) return false;
  const rec = value as { uri?: unknown; name?: unknown; type?: unknown };
  return typeof rec.uri === "string";
}

async function bytesFromExpoFile(uri: string): Promise<Uint8Array> {
  const { File } = await import("expo-file-system");
  const file = new File(uri);
  return asUint8(await file.bytes());
}

async function bytesFromFetch(uri: string): Promise<Uint8Array> {
  const res = await fetch(uri);
  const blob = await res.blob();
  return asUint8(await blob.arrayBuffer());
}

/**
 * Read a local JPEG as a real Blob so Expo fetch FormData can encode it.
 * Prefers `new File(uri)` from expo-file-system (has bytes()); falls back to
 * `fetch(uri).blob()`.
 */
export async function jpegBlobFromUri(
  uri: string,
  opts?: { readBytes?: BytesReader },
): Promise<Blob> {
  const raw = opts?.readBytes
    ? await opts.readBytes(uri)
    : await bytesFromExpoFile(uri).catch(() => bytesFromFetch(uri));
  return new Blob([asUint8(raw)], { type: SCAN_JPEG_TYPE });
}

export async function appendScanUploadParts(
  form: FormData,
  parts: readonly ScanUploadPart[],
  opts?: { readBytes?: BytesReader; blobFromUri?: (uri: string) => Promise<Blob> },
): Promise<FormData> {
  for (const part of parts) {
    const body = opts?.blobFromUri
      ? await opts.blobFromUri(part.uri)
      : await jpegBlobFromUri(part.uri, { readBytes: opts?.readBytes });
    if (isReactNativeUriFormPart(body) || !isExpoFetchFormPart(body)) {
      throw new Error("Unsupported FormDataPart implementation");
    }
    form.append(part.field, body, part.name);
  }
  return form;
}

export async function buildScanUploadForm(input: {
  cardId: string;
  grader: string;
  scanId?: string;
  parts: readonly ScanUploadPart[];
  readBytes?: BytesReader;
  blobFromUri?: (uri: string) => Promise<Blob>;
}): Promise<FormData> {
  const form = new FormData();
  form.append("cardId", input.cardId);
  form.append("grader", input.grader);
  if (input.scanId) form.append("scanId", input.scanId);
  await appendScanUploadParts(form, input.parts, {
    readBytes: input.readBytes,
    blobFromUri: input.blobFromUri,
  });
  return form;
}
