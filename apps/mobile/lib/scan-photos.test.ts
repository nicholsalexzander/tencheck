import { describe, expect, it } from "vitest";
import { isBundledSamplePhotoUri } from "./sample-uri";
import {
  capturePreviewSource,
  scanPhotoSources,
  scanUploadParts,
  shouldUseBundledSampleShutter,
  uploadUsesCapturedPhotos,
} from "./scan-photos";

const SAMPLE = { front: 101, back: 202 };
const FRONT = "file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/Camera/front.jpg";
const BACK = "file:///var/mobile/Containers/Data/Application/ABC/Library/Caches/Camera/back.jpg";
const BUNDLED = "file:///var/containers/Bundle/Application/TenCheck.app/assets/sample-card.png";

describe("real-scan photo sources", () => {
  it("grading and result use captured URIs, never the Kindling Burst asset", () => {
    const src = scanPhotoSources({ frontUri: FRONT, backUri: BACK, shot: false, demo: false }, SAMPLE);
    expect(src.front).toEqual({ uri: FRONT });
    expect(src.back).toEqual({ uri: BACK });
    expect(src.usedBundledSample).toBe(false);
    expect(src.front).not.toEqual(SAMPLE.front);
    expect(src.back).not.toEqual(SAMPLE.back);
  });

  it("does not fall back to sample art when a real scan is missing a URI", () => {
    const src = scanPhotoSources({ frontUri: null, backUri: null, shot: false, demo: false }, SAMPLE);
    expect(src.front).toBeNull();
    expect(src.back).toBeNull();
    expect(src.usedBundledSample).toBe(false);
  });

  it("isolates bundled art to shot/demo when there is no captured photo", () => {
    const shot = scanPhotoSources({ frontUri: null, backUri: null, shot: true }, SAMPLE);
    expect(shot.front).toBe(SAMPLE.front);
    expect(shot.usedBundledSample).toBe(true);
    const realStillWins = scanPhotoSources({ frontUri: FRONT, backUri: BACK, shot: true }, SAMPLE);
    expect(realStillWins.front).toEqual({ uri: FRONT });
    expect(realStillWins.usedBundledSample).toBe(false);
  });

  it("capture preview shows the captured URI, not Kindling Burst", () => {
    expect(
      capturePreviewSource({
        displayUri: FRONT,
        shot: false,
        side: "front",
        sample: SAMPLE,
      }),
    ).toEqual({ uri: FRONT });
    expect(
      capturePreviewSource({
        displayUri: null,
        shot: false,
        side: "front",
        sample: SAMPLE,
      }),
    ).toBeNull();
  });
});

describe("upload payload is the captured photos", () => {
  it("builds multipart parts from the captured front and back URIs", () => {
    const captured = { frontUri: FRONT, backUri: BACK };
    const parts = scanUploadParts(captured);
    expect(parts).toEqual([
      { field: "front", uri: FRONT, name: "front.jpg", type: "image/jpeg" },
      { field: "back", uri: BACK, name: "back.jpg", type: "image/jpeg" },
    ]);
    expect(uploadUsesCapturedPhotos(parts, captured)).toBe(true);
    expect(parts.every((p) => !isBundledSamplePhotoUri(p.uri))).toBe(true);
  });

  it("would detect a bundled sample upload (the live shutter no longer does this)", () => {
    expect(isBundledSamplePhotoUri(BUNDLED)).toBe(true);
    expect(isBundledSamplePhotoUri(FRONT)).toBe(false);
    const parts = scanUploadParts({ frontUri: BUNDLED, backUri: null });
    expect(uploadUsesCapturedPhotos(parts, { frontUri: BUNDLED, backUri: null })).toBe(false);
  });

  it("only uses bundled shutter fallback in shot mode", () => {
    expect(shouldUseBundledSampleShutter({ shot: false, liveCamera: false })).toBe(false);
    expect(shouldUseBundledSampleShutter({ shot: false, liveCamera: true })).toBe(false);
    expect(shouldUseBundledSampleShutter({ shot: true, liveCamera: false })).toBe(true);
  });
});
