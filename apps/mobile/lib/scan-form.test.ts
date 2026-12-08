import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendScanUploadParts,
  buildScanUploadForm,
  isExpoFetchFormPart,
  isReactNativeUriFormPart,
  jpegFormPartFromUri,
  SCAN_JPEG_TYPE,
} from "./scan-form";
import { scanUploadParts } from "./scan-photos";

const FRONT = "file:///tmp/ImageManipulator/front-out.jpg";
const BACK = "file:///tmp/ImageManipulator/back-out.jpg";
const RN_BLOB_ERROR = "Creating blobs from 'ArrayBuffer' and 'ArrayBufferView' are not supported";

function jpegBytes() {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
}

const NativeBlob = globalThis.Blob;

beforeEach(() => {
  globalThis.Blob = class RnBlob {
    constructor(parts: unknown[] = []) {
      for (const part of parts) {
        if (part instanceof ArrayBuffer || ArrayBuffer.isView(part)) {
          throw new Error(RN_BLOB_ERROR);
        }
      }
    }
  } as unknown as typeof Blob;
});

afterEach(() => {
  globalThis.Blob = NativeBlob;
});

function capturingForm() {
  const appended: { name: string; value: unknown }[] = [];
  const form = {
    append(name: string, value: unknown) {
      appended.push({ name, value });
    },
    get(name: string) {
      return appended.find((row) => row.name === name)?.value ?? null;
    },
  };
  return { form: form as unknown as FormData, appended };
}

describe("Expo fetch FormData parts", () => {
  it("stubs RN Blob so ArrayBuffer / typed-array parts throw", () => {
    expect(() => new Blob([jpegBytes()])).toThrow(/Creating blobs from/);
    expect(() => new Blob([jpegBytes().buffer])).toThrow(/Creating blobs from/);
  });

  it("rejects the React Native {uri,name,type} shape", () => {
    const rn = { uri: FRONT, name: "front.jpg", type: SCAN_JPEG_TYPE };
    expect(isReactNativeUriFormPart(rn)).toBe(true);
    expect(isExpoFetchFormPart(rn)).toBe(false);
  });

  it("builds a {name, type, bytes} part with JPEG magic, never a Blob", async () => {
    const part = await jpegFormPartFromUri(FRONT, "front.jpg", { readBytes: async () => jpegBytes() });
    expect(part.name).toBe("front.jpg");
    expect(typeof part.name).toBe("string");
    expect(part.type).toBe(SCAN_JPEG_TYPE);
    expect(typeof part.type).toBe("string");
    expect(typeof part.bytes).toBe("function");
    const bytes = await part.bytes();
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
    expect(isExpoFetchFormPart(part)).toBe(true);
    expect(isReactNativeUriFormPart(part)).toBe(false);
    expect(part instanceof Blob).toBe(false);
  });

  it("appends front/back parts with name, type, and bytes() — not {uri} or Blob", async () => {
    const { form, appended } = capturingForm();
    await appendScanUploadParts(form, scanUploadParts({ frontUri: FRONT, backUri: BACK }), {
      readBytes: async () => jpegBytes(),
    });

    const front = appended.find((row) => row.name === "front")?.value as {
      name: string;
      type: string;
      bytes: () => Promise<Uint8Array>;
    };
    const back = appended.find((row) => row.name === "back")?.value as {
      name: string;
      type: string;
      bytes: () => Promise<Uint8Array>;
    };
    expect(front).toBeTruthy();
    expect(back).toBeTruthy();
    for (const part of [front, back]) {
      expect(typeof part.name).toBe("string");
      expect(typeof part.type).toBe("string");
      expect(part.type).toBe(SCAN_JPEG_TYPE);
      expect(typeof part.bytes).toBe("function");
      expect("uri" in part).toBe(false);
      expect(part instanceof Blob).toBe(false);
      expect(isExpoFetchFormPart(part)).toBe(true);
      const bytes = await part.bytes();
      expect(bytes[0]).toBe(0xff);
      expect(bytes[1]).toBe(0xd8);
    }
    expect(front.name).toBe("front.jpg");
    expect(back.name).toBe("back.jpg");
  });

  it("includes grader/scanId string fields next to the JPEG parts without requiring cardId", async () => {
    const { form, appended } = capturingForm();
    const built = await buildScanUploadForm({
      grader: "PSA",
      scanId: "scan-1",
      parts: scanUploadParts({ frontUri: FRONT, backUri: null }),
      readBytes: async () => jpegBytes(),
    });
    expect(built).toBeInstanceOf(FormData);
    expect(built.get("cardId")).toBeNull();
    expect(built.get("grader")).toBe("PSA");
    expect(built.get("scanId")).toBe("scan-1");

    const withCard = await buildScanUploadForm({
      cardId: "gengar-fossil-holo",
      grader: "CGC",
      parts: scanUploadParts({ frontUri: FRONT, backUri: null }),
      readBytes: async () => jpegBytes(),
    });
    expect(withCard.get("cardId")).toBe("gengar-fossil-holo");

    await appendScanUploadParts(form, scanUploadParts({ frontUri: FRONT, backUri: null }), {
      readBytes: async () => jpegBytes(),
    });
    expect(appended[0]?.name).toBe("front");
    expect(isExpoFetchFormPart(appended[0]?.value)).toBe(true);
  });

  it("appends capture_aspect_warning next to the other upload fields when present", async () => {
    const withWarning = await buildScanUploadForm({
      grader: "PSA",
      scanId: "scan-1",
      parts: scanUploadParts({ frontUri: FRONT, backUri: null }),
      capture_aspect_warning: "tall_preview_crop",
      readBytes: async () => jpegBytes(),
    });
    expect(withWarning.get("capture_aspect_warning")).toBe("tall_preview_crop");
    expect(withWarning.get("grader")).toBe("PSA");

    const without = await buildScanUploadForm({
      grader: "PSA",
      parts: scanUploadParts({ frontUri: FRONT, backUri: null }),
      readBytes: async () => jpegBytes(),
    });
    expect(without.get("capture_aspect_warning")).toBeNull();
  });

  it("does not attach detector corners, quads, or capture hints", async () => {
    const form = await buildScanUploadForm({
      grader: "PSA",
      scanId: "scan-1",
      parts: scanUploadParts({ frontUri: FRONT, backUri: BACK }),
      readBytes: async () => jpegBytes(),
    });
    for (const name of ["corners", "hint", "capture_hint", "quad", "detection"]) {
      expect(form.get(name)).toBeNull();
    }
    expect(form.get("capture_meta")).toBeNull();
  });

  it("appends capture_meta JSON when provided and still omits crop hints", async () => {
    const capture_meta = JSON.stringify({
      app_build: "20",
      front: { source: "live_finder_auto", photo_size: { before: { w: 3024, h: 4032 }, after: { w: 1800, h: 2400 } } },
    });
    const form = await buildScanUploadForm({
      grader: "PSA",
      scanId: "scan-1",
      parts: scanUploadParts({ frontUri: FRONT, backUri: BACK }),
      capture_meta,
      readBytes: async () => jpegBytes(),
    });
    expect(form.get("capture_meta")).toBe(capture_meta);
    expect(form.get("capture_hint")).toBeNull();
    expect(form.get("corners")).toBeNull();
    expect(form.get("grader")).toBe("PSA");
  });
});
