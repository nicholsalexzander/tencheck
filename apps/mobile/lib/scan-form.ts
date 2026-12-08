import type { ScanUploadPart } from "./scan-photos";

export const SCAN_JPEG_TYPE = "image/jpeg";

export type ExpoJpegFormPart = {
  name: string;
  type: typeof SCAN_JPEG_TYPE;
  bytes: () => Promise<Uint8Array>;
};

type BytesReader = (uri: string) => Promise<Uint8Array>;

function asUint8(data: Uint8Array | ArrayBuffer): Uint8Array {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return copy;
}

/**
 * Expo SDK 58 convertFormDataAsync accepts Blob, or a plain object with
 * string `name`, string `type`, and `bytes()`. It throws
 * "Unsupported FormDataPart implementation" for `{ uri, name, type }`.
 * React Native Blob rejects ArrayBuffer / typed-array parts, so we never
 * construct a Blob from JPEG bytes.
 */
export function isExpoFetchFormPart(value: unknown): value is ExpoJpegFormPart {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rec = value as { name?: unknown; type?: unknown; bytes?: unknown; uri?: unknown };
  if (typeof rec.uri === "string" && typeof rec.bytes !== "function") return false;
  return (
    typeof rec.name === "string" &&
    rec.name.length > 0 &&
    typeof rec.type === "string" &&
    rec.type.length > 0 &&
    typeof rec.bytes === "function"
  );
}

export function isReactNativeUriFormPart(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (typeof (value as { bytes?: unknown }).bytes === "function") return false;
  return typeof (value as { uri?: unknown }).uri === "string";
}

async function bytesFromExpoFile(uri: string): Promise<Uint8Array> {
  const { File } = await import("expo-file-system");
  const file = new File(uri);
  return asUint8(await file.bytes());
}

async function bytesFromFetchBuffer(uri: string): Promise<Uint8Array> {
  const res = await fetch(uri);
  return asUint8(await res.arrayBuffer());
}

export async function readJpegBytes(
  uri: string,
  opts?: { readBytes?: BytesReader },
): Promise<Uint8Array> {
  if (opts?.readBytes) return asUint8(await opts.readBytes(uri));
  return bytesFromExpoFile(uri).catch(() => bytesFromFetchBuffer(uri));
}

export function expoJpegFormPart(name: string, bytes: Uint8Array): ExpoJpegFormPart {
  const copy = asUint8(bytes);
  return {
    name,
    type: SCAN_JPEG_TYPE,
    bytes: async () => copy,
  };
}

export async function jpegFormPartFromUri(
  uri: string,
  name: string,
  opts?: { readBytes?: BytesReader },
): Promise<ExpoJpegFormPart> {
  return expoJpegFormPart(name, await readJpegBytes(uri, opts));
}

export async function appendScanUploadParts(
  form: FormData,
  parts: readonly ScanUploadPart[],
  opts?: { readBytes?: BytesReader },
): Promise<FormData> {
  for (const part of parts) {
    const body = await jpegFormPartFromUri(part.uri, part.name, opts);
    if (!isExpoFetchFormPart(body) || isReactNativeUriFormPart(body)) {
      throw new Error("Unsupported FormDataPart implementation");
    }
    form.append(part.field, body as unknown as Blob);
  }
  return form;
}

export async function buildScanUploadForm(input: {
  cardId?: string;
  grader: string;
  scanId?: string;
  parts: readonly ScanUploadPart[];
  readBytes?: BytesReader;
  capture_aspect_warning?: string;
  /** Optional JSON telemetry. Never a crop/grade hint. */
  capture_meta?: string;
}): Promise<FormData> {
  // Corner-hint or crop of the uploaded JPEG is a future, gated change.
  // Do not append detector corners, quads, or a warped still here. The server
  // finds edges itself; the grade must come only from server-measured data.
  // `capture_meta` is numbers/enums for failed-scan logs only.
  const form = new FormData();
  if (input.cardId) form.append("cardId", input.cardId);
  form.append("grader", input.grader);
  if (input.scanId) form.append("scanId", input.scanId);
  if (input.capture_aspect_warning) {
    form.append("capture_aspect_warning", input.capture_aspect_warning);
  }
  if (input.capture_meta) {
    form.append("capture_meta", input.capture_meta);
  }
  await appendScanUploadParts(form, input.parts, { readBytes: input.readBytes });
  return form;
}
