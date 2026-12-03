import type { ImagePickerOptions } from "expo-image-picker";

/** iOS PHPicker keeps HEIC when mode is Current (Expo's native default). Compatible transcodes to JPEG. */
export function libraryPickerOptions(): ImagePickerOptions {
  return {
    mediaTypes: ["images"],
    quality: 0.85,
    allowsMultipleSelection: false,
    preferredAssetRepresentationMode: "compatible" as ImagePickerOptions["preferredAssetRepresentationMode"],
    shouldDownloadFromNetwork: true,
  };
}

export function cameraCaptureOptions(): { quality: number; imageType: "jpg" } {
  return { quality: 0.85, imageType: "jpg" };
}

export function sizeFromPickerAsset(asset: {
  uri: string;
  width?: number | null;
  height?: number | null;
}): { uri: string; width?: number; height?: number } {
  const width = asset.width && asset.width > 0 ? asset.width : undefined;
  const height = asset.height && asset.height > 0 ? asset.height : undefined;
  return { uri: asset.uri, width, height };
}
