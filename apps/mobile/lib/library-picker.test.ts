import { describe, expect, it } from "vitest";
import { cameraCaptureOptions, libraryPickerOptions, sizeFromPickerAsset } from "./library-picker";

describe("library and camera capture options", () => {
  it("asks PHPicker for Compatible JPEG and iCloud download", () => {
    const opts = libraryPickerOptions();
    expect(opts.preferredAssetRepresentationMode).toBe("compatible");
    expect(opts.shouldDownloadFromNetwork).toBe(true);
    expect(opts.mediaTypes).toEqual(["images"]);
  });

  it("asks the in-app camera for JPEG", () => {
    expect(cameraCaptureOptions()).toEqual({ quality: 0.85, imageType: "jpg" });
  });

  it("drops missing picker width/height so prepare falls back to 1600px", () => {
    expect(sizeFromPickerAsset({ uri: "file://x.jpg", width: 0, height: 0 })).toEqual({
      uri: "file://x.jpg",
    });
    expect(sizeFromPickerAsset({ uri: "file://x.jpg", width: 8064, height: 6048 })).toEqual({
      uri: "file://x.jpg",
      width: 8064,
      height: 6048,
    });
  });
});
