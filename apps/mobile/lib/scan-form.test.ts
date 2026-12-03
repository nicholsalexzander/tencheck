import { describe, expect, it } from "vitest";
import {
  appendScanUploadParts,
  buildScanUploadForm,
  isExpoFetchFormPart,
  isReactNativeUriFormPart,
  jpegBlobFromUri,
  SCAN_JPEG_TYPE,
} from "./scan-form";
import { scanUploadParts } from "./scan-photos";

const FRONT = "file:///tmp/ImageManipulator/front-out.jpg";
const BACK = "file:///tmp/ImageManipulator/back-out.jpg";

function jpegBytes() {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
}

describe("Expo fetch FormData parts", () => {
  it("rejects the React Native {uri,name,type} shape that throws Unsupported FormDataPart", () => {
    const rn = { uri: FRONT, name: "front.jpg", type: SCAN_JPEG_TYPE };
    expect(isReactNativeUriFormPart(rn)).toBe(true);
    expect(isExpoFetchFormPart(rn)).toBe(false);
    expect(isExpoFetchFormPart(new Blob([jpegBytes()], { type: SCAN_JPEG_TYPE }))).toBe(true);
  });

  it("builds a JPEG Blob from bytes, never a plain uri object", async () => {
    const blob = await jpegBlobFromUri(FRONT, { readBytes: async () => jpegBytes() });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe(SCAN_JPEG_TYPE);
    expect(isReactNativeUriFormPart(blob)).toBe(false);
  });

  it("appends Blob/File parts named front.jpg/back.jpg on fields front/back", async () => {
    const parts = scanUploadParts({ frontUri: FRONT, backUri: BACK });
    const form = new FormData();
    await appendScanUploadParts(form, parts, { readBytes: async () => jpegBytes() });

    const front = form.get("front");
    const back = form.get("back");
    expect(front).toBeInstanceOf(Blob);
    expect(back).toBeInstanceOf(Blob);
    expect(isReactNativeUriFormPart(front)).toBe(false);
    expect(isReactNativeUriFormPart(back)).toBe(false);
    expect(isExpoFetchFormPart(front)).toBe(true);
    expect(isExpoFetchFormPart(back)).toBe(true);

    expect(front).toBeInstanceOf(File);
    expect(back).toBeInstanceOf(File);
    const frontFile = front as File;
    const backFile = back as File;
    expect(frontFile.name).toBe("front.jpg");
    expect(backFile.name).toBe("back.jpg");
    expect(frontFile.type).toBe(SCAN_JPEG_TYPE);
    expect(backFile.type).toBe(SCAN_JPEG_TYPE);
    expect("uri" in frontFile).toBe(false);
  });

  it("includes cardId/grader/scanId string fields next to the JPEG files", async () => {
    const form = await buildScanUploadForm({
      cardId: "charizard-base-holo",
      grader: "PSA",
      scanId: "scan-1",
      parts: scanUploadParts({ frontUri: FRONT, backUri: null }),
      readBytes: async () => jpegBytes(),
    });
    expect(form.get("cardId")).toBe("charizard-base-holo");
    expect(form.get("grader")).toBe("PSA");
    expect(form.get("scanId")).toBe("scan-1");
    expect(form.get("front")).toBeInstanceOf(Blob);
    expect(form.get("back")).toBeNull();
  });
});
