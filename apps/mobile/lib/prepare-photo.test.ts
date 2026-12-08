import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FRIENDLY_PHOTO_TOO_SMALL,
  PhotoTooSmallError,
  SCAN_JPEG_QUALITY,
  SCAN_MAX_LONG_EDGE_PX,
  downscaleSize,
} from "@tencheck/shared";
import {
  captureAspectWarning,
  manipulatorActionsFor,
  prepareScanPhoto,
  prepareScanPhotos,
  resolveImageManipulator,
} from "./prepare-photo";

describe("on-device downscale", () => {
  it("plans a long-edge resize for 12MP photos and jpeg compress", () => {
    const actions = manipulatorActionsFor(4032, 3024);
    const size = downscaleSize(4032, 3024);
    expect(actions).toEqual([{ resize: { width: size.width } }]);
    expect(size.width).toBe(SCAN_MAX_LONG_EDGE_PX);
    expect(manipulatorActionsFor(1200, 900)).toEqual([]);
    expect(manipulatorActionsFor(3024, 4032)).toEqual([{ resize: { height: SCAN_MAX_LONG_EDGE_PX } }]);
  });

  it("runs the manipulator with jpeg quality 0.72 and returns the compressed URI", async () => {
    const calls: unknown[] = [];
    const out = await prepareScanPhoto("file://camera-front.jpg", {
      width: 4032,
      height: 3024,
      sizeOf: async () => 380_000,
      manipulate: async (uri, actions, opts) => {
        calls.push({ uri, actions, opts });
        return { uri: "file://camera-front-small.jpg", width: 2400, height: 1800 };
      },
    });
    expect(out.uri).toBe("file://camera-front-small.jpg");
    expect(calls[0]).toEqual({
      uri: "file://camera-front.jpg",
      actions: [{ resize: { width: SCAN_MAX_LONG_EDGE_PX } }],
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
        return { uri: "file:///tmp/IMG_4820.jpg", width: 2400, height: 1800 };
      },
    });
    expect(heic.uri).toBe("file:///tmp/IMG_4820.jpg");
    expect(calls[0]?.opts).toEqual({
      compress: SCAN_JPEG_QUALITY,
      format: "jpeg",
      maxLongEdge: SCAN_MAX_LONG_EDGE_PX,
    });
    expect(manipulatorActionsFor(8064, 6048)).toEqual([{ resize: { width: SCAN_MAX_LONG_EDGE_PX } }]);
    expect(manipulatorActionsFor(undefined, undefined)).toEqual([{ resize: { width: SCAN_MAX_LONG_EDGE_PX } }]);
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
          return { uri: `${uri}.out`, width: 2400, height: 1800 };
        },
      },
    );
    expect(n).toBe(2);
    expect(prepared.frontUri).toBe("file://front.jpg.out");
    expect(prepared.backUri).toBe("file://back.jpg.out");
    expect(prepared.frontPhotoSize).toEqual({
      before: { w: 4032, h: 3024 },
      after: { w: 2400, h: 1800 },
    });
    expect(prepared.backPhotoSize).toEqual({
      before: { w: 4032, h: 3024 },
      after: { w: 2400, h: 1800 },
    });
  });

  it("when over the byte budget, lowers quality before shrinking, each step from the original", async () => {
    const calls: { uri: string; opts: { compress: number; maxLongEdge?: number } }[] = [];
    const sizes = [1_500_000, 900_000];
    let n = 0;
    const out = await prepareScanPhoto("file://cam.jpg", {
      width: 4032,
      height: 3024,
      sizeOf: async () => sizes[Math.min(n++, sizes.length - 1)] ?? null,
      manipulate: async (uri, _actions, opts) => {
        calls.push({ uri, opts });
        const long = opts.maxLongEdge ?? SCAN_MAX_LONG_EDGE_PX;
        return { uri: `file://step${calls.length}.jpg`, width: long, height: Math.round((long * 3) / 4) };
      },
    });
    expect(calls.map((c) => [c.opts.maxLongEdge, c.opts.compress])).toEqual([
      [SCAN_MAX_LONG_EDGE_PX, SCAN_JPEG_QUALITY],
      [2400, 0.6],
    ]);
    expect(calls.slice(1).every((c) => c.uri === "file://cam.jpg")).toBe(true);
    expect(out.uri).toBe("file://step2.jpg");
    expect(out.bytes).toBe(900_000);
    expect(out.width).toBe(2400);
    expect(out.height).toBe(1800);
  });
});

describe("capture aspect warning", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not warn on a 3:4 portrait capture", () => {
    expect(captureAspectWarning(3024, 4032)).toBeUndefined();
    expect(captureAspectWarning(1800, 2400)).toBeUndefined();
  });

  it("warns on the old tall iOS preview crop and then refuses the too-small upload", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(captureAspectWarning(1860, 4032)).toBe("tall_preview_crop");
    expect(captureAspectWarning(1105, 2400)).toBe("tall_preview_crop");
    await expect(
      prepareScanPhoto("file://tall.jpg", {
        width: 1860,
        height: 4032,
        sizeOf: async () => 380_000,
        manipulate: async () => ({ uri: "file://tall-out.jpg", width: 1107, height: 2400 }),
      }),
    ).rejects.toBeInstanceOf(PhotoTooSmallError);
    expect(warn).toHaveBeenCalled();
    const logged = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(logged.capture_aspect_warning).toBe("tall_preview_crop");
    expect(logged.width).toBe(1860);
    expect(logged.height).toBe(4032);
  });
});

describe("upload size guard", () => {
  it("does not upload VGA or any final size under 1800x2400", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(
      prepareScanPhoto("file://vga.jpg", {
        width: 480,
        height: 640,
        sizeOf: async () => 80_000,
        manipulate: async () => ({ uri: "file://vga-out.jpg", width: 480, height: 640 }),
      }),
    ).rejects.toMatchObject({
      name: "PhotoTooSmallError",
      message: FRIENDLY_PHOTO_TOO_SMALL,
      width: 480,
      height: 640,
    });
    await expect(
      prepareScanPhoto("file://ok.jpg", {
        width: 3024,
        height: 4032,
        sizeOf: async () => 380_000,
        manipulate: async () => ({ uri: "file://ok-out.jpg", width: 1800, height: 2400 }),
      }),
    ).resolves.toMatchObject({ uri: "file://ok-out.jpg", width: 1800, height: 2400 });
    const refused = info.mock.calls
      .map((c) => {
        try {
          return JSON.parse(String(c[0])) as { event?: string; refused?: boolean; width?: number };
        } catch {
          return null;
        }
      })
      .find((row) => row?.event === "capture_photo_size" && row.refused === true);
    expect(refused).toMatchObject({ event: "capture_photo_size", width: 480, refused: true });
    info.mockRestore();
  });
});

describe("expected upload dimensions", () => {
  it("3:4 input becomes 1800x2400; the old tall crop stayed ~1107x2400", () => {
    expect(downscaleSize(3024, 4032)).toEqual({ width: 1800, height: 2400, didScale: true });
    expect(manipulatorActionsFor(3024, 4032)).toEqual([{ resize: { height: SCAN_MAX_LONG_EDGE_PX } }]);
    const old = downscaleSize(1860, 4032);
    expect(old).toEqual({ width: 1107, height: 2400, didScale: true });
    expect(old.width).toBeLessThan(1200);
  });
});
