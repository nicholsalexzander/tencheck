import { describe, expect, it } from "vitest";
import { SCAN_JPEG_QUALITY, SCAN_MAX_LONG_EDGE_PX, downscaleSize } from "@tencheck/shared";
import { manipulatorActionsFor, prepareScanPhoto, prepareScanPhotos } from "./prepare-photo";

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
      opts: { compress: SCAN_JPEG_QUALITY, format: "jpeg" },
    });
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
