import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { inspectImage, tinyPng } from "./image-meta";
import { stripJpegMetadata } from "./failed-scan-jpeg";

function tinyJpeg(): Buffer {
  const width = 8;
  const height = 8;
  const data = Buffer.alloc(width * height * 4, 120);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return Buffer.from(jpeg.encode({ data, width, height }, 80).data);
}

/** Insert an APP1 Exif segment that includes a GPS IFD pointer, after SOI. */
function jpegWithExifGps(base: Buffer): Buffer {
  const payload = Buffer.concat([
    Buffer.from("Exif\0\0", "binary"),
    Buffer.from("II"),
    Buffer.from([42, 0]),
    Buffer.from([8, 0, 0, 0]),
    Buffer.from([1, 0]),
    // Tag 0x8825 GPS IFD pointer, type LONG, count 1
    Buffer.from([0x25, 0x88, 0x04, 0x00, 0x01, 0x00, 0x00, 0x00, 26, 0, 0, 0]),
    Buffer.from("GPS"),
  ]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + payload.length, 2);
  payload.copy(app1, 4);
  return Buffer.concat([base.subarray(0, 2), app1, base.subarray(2)]);
}

describe("stripJpegMetadata", () => {
  it("drops an EXIF GPS APP1 segment and keeps the JPEG decodable at the same pixel size", () => {
    const base = tinyJpeg();
    const withGps = jpegWithExifGps(base);
    expect(withGps.includes(Buffer.from("Exif"))).toBe(true);
    expect(withGps.includes(Buffer.from("GPS"))).toBe(true);
    expect(withGps.byteLength).toBeGreaterThan(base.byteLength);

    const stripped = stripJpegMetadata(withGps);
    expect(stripped.includes(Buffer.from("Exif"))).toBe(false);
    expect(stripped.includes(Buffer.from("GPS"))).toBe(false);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);
    const before = inspectImage(withGps);
    const after = inspectImage(stripped);
    expect(after.format).toBe("jpeg");
    expect(after.width).toBe(before.width);
    expect(after.height).toBe(before.height);
    expect(after.bytes).toBe(stripped.byteLength);
    expect(after.bytes).toBeLessThan(withGps.byteLength);
    expect(stripped.equals(base)).toBe(true);
    expect(jpeg.decode(stripped, { useTArray: true }).width).toBe(
      jpeg.decode(base, { useTArray: true }).width,
    );
  });

  it("leaves PNG bytes unchanged", () => {
    const png = tinyPng(16, 24, 90);
    expect(stripJpegMetadata(png).equals(png)).toBe(true);
  });
});
