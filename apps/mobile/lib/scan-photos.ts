import { isBundledSamplePhotoUri } from "./sample-uri";

export type AssetRef = { uri: string } | number;

export type PhotoSourceSet = {
  front: AssetRef | null;
  back: AssetRef | null;
  usedBundledSample: boolean;
};

export type SampleAssets = { front: number; back: number };

export type ScanUploadPart = {
  field: "front" | "back";
  uri: string;
  name: string;
  type: "image/jpeg";
};

/** Shot / marketing screenshots may use bundled art. Real scans never do. */
export function shouldUseBundledSampleShutter(input: {
  shot: boolean;
  liveCamera: boolean;
}): boolean {
  return input.shot && !input.liveCamera;
}

export function capturePreviewSource(input: {
  displayUri: string | null;
  shot: boolean;
  side: "front" | "back";
  sample: SampleAssets;
}): AssetRef | null {
  if (input.displayUri) return { uri: input.displayUri };
  if (input.shot) return input.side === "front" ? input.sample.front : input.sample.back;
  return null;
}

function uriSource(uri: string | null | undefined): { uri: string } | null {
  if (!uri || isBundledSamplePhotoUri(uri)) return null;
  return { uri };
}

/**
 * Real-scan screens show captured URIs only. Bundled Kindling Burst art is
 * isolated to shot/demo when no captured photo exists.
 */
export function scanPhotoSources(
  input: {
    frontUri?: string | null;
    backUri?: string | null;
    shot?: boolean;
    demo?: boolean;
  },
  sample: SampleAssets,
): PhotoSourceSet {
  const front = uriSource(input.frontUri);
  const back = uriSource(input.backUri);
  if (front || back) {
    return { front, back, usedBundledSample: false };
  }
  if (input.shot || input.demo) {
    return { front: sample.front, back: sample.back, usedBundledSample: true };
  }
  return { front: null, back: null, usedBundledSample: false };
}

export function scanUploadParts(input: {
  frontUri: string;
  backUri: string | null;
}): ScanUploadPart[] {
  const parts: ScanUploadPart[] = [
    { field: "front", uri: input.frontUri, name: "front.jpg", type: "image/jpeg" },
  ];
  if (input.backUri) {
    parts.push({ field: "back", uri: input.backUri, name: "back.jpg", type: "image/jpeg" });
  }
  return parts;
}

export function uploadUsesCapturedPhotos(
  parts: readonly ScanUploadPart[],
  captured: { frontUri: string; backUri: string | null },
): boolean {
  const front = parts.find((p) => p.field === "front");
  const back = parts.find((p) => p.field === "back");
  if (!front || front.uri !== captured.frontUri) return false;
  if (isBundledSamplePhotoUri(front.uri)) return false;
  if (captured.backUri) {
    if (!back || back.uri !== captured.backUri) return false;
    if (isBundledSamplePhotoUri(back.uri)) return false;
  }
  return true;
}
