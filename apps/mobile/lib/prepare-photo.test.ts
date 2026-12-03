import { describe, expect, it } from "vitest";
import { SCAN_JPEG_QUALITY, SCAN_MAX_LONG_EDGE_PX, downscaleSize } from "@tencheck/shared";
import { manipulatorActionsFor, prepareScanPhoto, prepareScanPhotos, resolveImageManipulator } from "./prepare-photo";

describe("on-device downscale", () => {
  it("plans a long-edge resize for 12MP photos and jpeg compress", () => {
    const actions = manipulatorActionsFor(4032, 3024);
    const size = downscaleSize(4032, 3024);
    expect(actions).toEqual([{ resize: { width: size.width } }]);
    expect(size.width).toBe(SCAN_MAX_LONG_EDGE_PX);
    expect(manipulatorActionsFor(1200, 900)).toEqual([]);
    expect(manipulatorActionsFor(3024, 4032)).toEqual([{ resize: { height: 1600 } }]);
  });

  it("runs the manipulator with jpeg quality 0.72 and returns the compressed URI", async () => {
    const calls: unknown[] = [];
    const out = await prepareScanPhoto("file://camera-front.jpg", {
      width: 4032,
      height: 3024,
      sizeOf: async () => 380_000,
      manipulate: async (uri, actions, opts) => {
        calls.push({ uri, actions, opts });
        return { uri: "file://camera-front-small.jpg", width: 1600, height: 1200 };
      },
    });
    expect(out.uri).toBe("file://camera-front-small.jpg");
    expect(calls[0]).toEqual({
      uri: "file://camera-front.jpg",
      actions: [{ resize: { width: 1600 } }],
      opts: { compress: SCAN_JPEG_QUALITY, format: "jpeg", maxLongEdge: SCAN_MAX_LONG_EDGE_PX },
    });
  });

  it("always passes maxLongEdge so 48MP and HEIC loads downsample", async () => {
    const calls: { uri: string; opts: { maxLongEdge?: number; format: string } }[] = [];
    const heic = await prepareScanPhoto("file:///tmp/IMG_4820.HEIC", {
      width: 8064,
      height: 6048,
      sizeOf: async () => 380_000,
      manipulate: async (uri, actions, opts) => {
        calls.push({ uri, opts });
        if (!opts.maxLongEdge) throw new Error(`File '${uri}' is not readable`);
        return { uri: "file:///tmp/IMG_4820.jpg", width: 1600, height: 1200 };
      },
    });
    expect(heic.uri).toBe("file:///tmp/IMG_4820.jpg");
    expect(calls[0]?.opts).toEqual({
      compress: SCAN_JPEG_QUALITY,
      format: "jpeg",
      maxLongEdge: SCAN_MAX_LONG_EDGE_PX,
    });
    expect(manipulatorActionsFor(8064, 6048)).toEqual([{ resize: { width: 1600 } }]);
    expect(manipulatorActionsFor(undefined, undefined)).toEqual([{ resize: { width: 1600 } }]);
  });

  it("resolves SaveFormat from a default-export Metro interop module", () => {
    const api = resolveImageManipulator({
      default: {
        SaveFormat: { JPEG: "jpeg", PNG: "png" },
        manipulateAsync: async () => ({ uri: "x" }),
      },
    });
    expect(api.SaveFormat.JPEG).toBe("jpeg");
    expect(typeof api.manipulateAsync).toBe("function");
  });

  it("prefers ImageManipulator.manipulate when Metro puts it on the namespace", () => {
    const api = resolveImageManipulator({
      ImageManipulator: {
        manipulate: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ uri: "y" }) }) }),
      },
      SaveFormat: { JPEG: "jpeg", PNG: "png" },
    });
    expect(typeof api.manipulate).toBe("function");
  });

  it("prepares front and back independently for the upload payload", async () => {
    let n = 0;
    const prepared = await prepareScanPhotos(
      {
        frontUri: "file://front.jpg",
        backUri: "file://back.jpg",
        frontWidth: 4032,
        frontHeight: 3024,
        backWidth: 4032,
        backHeight: 3024,
      },
      {
        sizeOf: async () => 300_000,
        manipulate: async (uri) => {
          n += 1;
          return { uri: `${uri}.out`, width: 1600, height: 1200 };
        },
      },
    );
    expect(n).toBe(2);
    expect(prepared).toEqual({
      frontUri: "file://front.jpg.out",
      backUri: "file://back.jpg.out",
    });
  });
});
