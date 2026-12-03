const SAMPLE_MARKERS = ["sample-card", "tide-serpent", "silver-rookie"];

/** Metro/bundled asset URIs for Kindling Burst and the other demo illustrations. */
export function isBundledSamplePhotoUri(uri: string): boolean {
  const n = uri.toLowerCase().replace(/\\/g, "/");
  return SAMPLE_MARKERS.some((marker) => n.includes(marker));
}
