import {
  PhotoTooSmallError,
  SCAN_JPEG_QUALITY,
  SCAN_MAX_BYTES_PER_IMAGE,
  SCAN_MAX_LONG_EDGE_PX,
  SCAN_OVERSIZE_LADDER,
  downscaleSize,
  uploadPixelsTooSmall,
} from "@tencheck/shared";
import { logCapturePhotoSize } from "./capture-frame";

/** Portrait 3:4 is 0.75. iOS full-screen preview crop was ~0.46. */
export const TALL_CAPTURE_ASPECT = 0.6;

export type CaptureAspectWarning = "tall_preview_crop";

export function captureAspectWarning(
  width?: number,
  height?: number,
): CaptureAspectWarning | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  if (width / height < TALL_CAPTURE_ASPECT) return "tall_preview_crop";
  return undefined;
}

export function logCaptureAspectWarning(width?: number, height?: number): CaptureAspectWarning | undefined {
  const warning = captureAspectWarning(width, height);
  if (!warning) return undefined;
  console.warn(
    JSON.stringify({
      capture_aspect_warning: warning,
      width,
      height,
      aspect: width && height ? width / height : undefined,
    }),
  );
  return warning;
}

export type ManipulateAction = { resize: { width?: number; height?: number } };

export type ManipulateOpts = {
  compress: number;
  format: "jpeg" | "png";
  maxLongEdge?: number;
};

export type ManipulateFn = (
  uri: string,
  actions: ManipulateAction[],
  opts: ManipulateOpts,
) => Promise<{ uri: string; width?: number; height?: number }>;

export function assertUploadPixels(
  width?: number,
  height?: number,
  meta?: {
    face?: "front" | "back";
    pictureSize?: string;
    availablePictureSizes?: readonly string[];
  },
): void {
  if (uploadPixelsTooSmall(width, height) && width != null && height != null) {
    logCapturePhotoSize({
      stage: "upload",
      face: meta?.face,
      pictureSize: meta?.pictureSize,
      availablePictureSizes: meta?.availablePictureSizes,
      width,
      height,
      refused: true,
    });
    throw new PhotoTooSmallError(width, height);
  }
}

type ManipulatorContext = {
  resize: (size: { width?: number; height?: number }) => ManipulatorContext;
  renderAsync: () => Promise<{
    saveAsync: (opts: { compress: number; format: string }) => Promise<{
      uri: string;
      width?: number;
      height?: number;
    }>;
    release?: () => void;
  }>;
  release?: () => void;
};

export function manipulatorActionsFor(
  width?: number,
  height?: number,
  maxLongEdge = SCAN_MAX_LONG_EDGE_PX,
): ManipulateAction[] {
  if (width && height) {
    const size = downscaleSize(width, height, maxLongEdge);
    if (!size.didScale) return [];
    return width >= height ? [{ resize: { width: size.width } }] : [{ resize: { height: size.height } }];
  }
  return [{ resize: { width: maxLongEdge } }];
}

export function resolveImageManipulator(mod: Record<string, unknown>): {
  manipulate?: (uri: string, options?: { maxWidth?: number; maxHeight?: number }) => ManipulatorContext;
  manipulateAsync?: ManipulateFn;
  SaveFormat: { JPEG: string; PNG: string };
} {
  const nested = mod.default;
  const ns =
    nested && typeof nested === "object"
      ? { ...mod, ...(nested as Record<string, unknown>) }
      : mod;
  const ImageManipulator = (ns.ImageManipulator ?? ns) as {
    manipulate?: (uri: string, options?: { maxWidth?: number; maxHeight?: number }) => ManipulatorContext;
  };
  const SaveFormat = (ns.SaveFormat as { JPEG: string; PNG: string } | undefined) ?? {
    JPEG: "jpeg",
    PNG: "png",
  };
  return {
    manipulate: ImageManipulator.manipulate?.bind(ImageManipulator),
    manipulateAsync: ns.manipulateAsync as ManipulateFn | undefined,
    SaveFormat,
  };
}

async function defaultManipulate(
  uri: string,
  actions: ManipulateAction[],
  opts: ManipulateOpts,
): Promise<{ uri: string; width?: number; height?: number }> {
  let mod: Record<string, unknown>;
  try {
    mod = (await import("expo-image-manipulator")) as unknown as Record<string, unknown>;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Image manipulator import failed: ${detail}`);
  }
  const api = resolveImageManipulator(mod);
  const maxLongEdge = opts.maxLongEdge ?? SCAN_MAX_LONG_EDGE_PX;
  const format = opts.format === "png" ? api.SaveFormat.PNG : api.SaveFormat.JPEG;

  if (typeof api.manipulate === "function") {
    try {
      const ctx = api.manipulate(uri, { maxWidth: maxLongEdge, maxHeight: maxLongEdge });
      if (ctx && typeof ctx.renderAsync === "function") {
        const resize = actions[0]?.resize;
        const next =
          resize && (resize.width || resize.height) && typeof ctx.resize === "function"
            ? ctx.resize(resize)
            : ctx;
        const image = await next.renderAsync();
        try {
          const saved = await image.saveAsync({ compress: opts.compress, format });
          return { uri: saved.uri, width: saved.width, height: saved.height };
        } finally {
          image.release?.();
          next.release?.();
        }
      }
    } catch (err) {
      if (typeof api.manipulateAsync !== "function") {
        throw err instanceof Error ? err : new Error("Image manipulator context API mismatch");
      }
    }
  }

  if (typeof api.manipulateAsync !== "function") {
    throw new Error("Image manipulator is unavailable");
  }
  return api.manipulateAsync(uri, actions, {
    compress: opts.compress,
    format: "jpeg",
    maxLongEdge,
  });
}

async function defaultSizeOf(uri: string): Promise<number | null> {
  try {
    const FileSystem = await import("expo-file-system/legacy");
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && "size" in info && typeof info.size === "number") return info.size;
  } catch {
    /* tests / web */
  }
  return null;
}

export type PreparedPhotoSize = {
  before?: { w: number; h: number };
  after?: { w: number; h: number };
};

function photoWh(width?: number, height?: number): { w: number; h: number } | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  return { w: Math.round(width), h: Math.round(height) };
}

export async function prepareScanPhoto(
  uri: string,
  opts?: {
    width?: number;
    height?: number;
    face?: "front" | "back";
    pictureSize?: string;
    availablePictureSizes?: readonly string[];
    manipulate?: ManipulateFn;
    sizeOf?: (uri: string) => Promise<number | null>;
  },
): Promise<{
  uri: string;
  width?: number;
  height?: number;
  bytes?: number | null;
  capture_aspect_warning?: CaptureAspectWarning;
  photo_size: PreparedPhotoSize;
}> {
  const manipulate = opts?.manipulate ?? defaultManipulate;
  const sizeOf = opts?.sizeOf ?? defaultSizeOf;
  const captureLog = {
    face: opts?.face,
    pictureSize: opts?.pictureSize,
    availablePictureSizes: opts?.availablePictureSizes,
  };
  const capture_aspect_warning = logCaptureAspectWarning(opts?.width, opts?.height);
  const before = photoWh(opts?.width, opts?.height);
  if (opts?.width && opts?.height) {
    logCapturePhotoSize({
      stage: "raw",
      ...captureLog,
      width: opts.width,
      height: opts.height,
      refused: uploadPixelsTooSmall(opts.width, opts.height),
    });
    assertUploadPixels(opts.width, opts.height, captureLog);
  }
  const actions = manipulatorActionsFor(opts?.width, opts?.height);
  const result = await manipulate(uri, actions, {
    compress: SCAN_JPEG_QUALITY,
    format: "jpeg",
    maxLongEdge: SCAN_MAX_LONG_EDGE_PX,
  });
  if (!/\.jpe?g(\?|$)/i.test(result.uri) && /\.hei[cf](\?|$)/i.test(result.uri)) {
    throw new Error(`File '${result.uri}' is not readable`);
  }
  let bytes = await sizeOf(result.uri);
  if (bytes != null && bytes > SCAN_MAX_BYTES_PER_IMAGE) {
    // Lower quality before shrinking; each step starts from the original capture.
    let last: { uri: string; width?: number; height?: number } = result;
    for (const step of SCAN_OVERSIZE_LADDER) {
      const tighter = downscaleSize(opts?.width ?? result.width ?? step.maxLongEdge, opts?.height ?? result.height ?? step.maxLongEdge, step.maxLongEdge);
      if (uploadPixelsTooSmall(tighter.width, tighter.height)) continue;
      last = await manipulate(
        uri,
        tighter.width >= tighter.height
          ? [{ resize: { width: tighter.width } }]
          : [{ resize: { height: tighter.height } }],
        { compress: step.compress, format: "jpeg", maxLongEdge: step.maxLongEdge },
      );
      bytes = await sizeOf(last.uri);
      if (bytes == null || bytes <= SCAN_MAX_BYTES_PER_IMAGE) break;
    }
    logCapturePhotoSize({
      stage: "upload",
      ...captureLog,
      width: last.width,
      height: last.height,
      refused: uploadPixelsTooSmall(last.width, last.height),
    });
    assertUploadPixels(last.width, last.height, captureLog);
    return {
      uri: last.uri,
      width: last.width,
      height: last.height,
      bytes,
      photo_size: { ...(before ? { before } : {}), after: photoWh(last.width, last.height) },
      ...(capture_aspect_warning ? { capture_aspect_warning } : {}),
    };
  }
  logCapturePhotoSize({
    stage: "upload",
    ...captureLog,
    width: result.width,
    height: result.height,
    refused: uploadPixelsTooSmall(result.width, result.height),
  });
  assertUploadPixels(result.width, result.height, captureLog);
  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    bytes,
    photo_size: { ...(before ? { before } : {}), after: photoWh(result.width, result.height) },
    ...(capture_aspect_warning ? { capture_aspect_warning } : {}),
  };
}

export async function prepareScanPhotos(
  input: {
    frontUri: string;
    backUri: string | null;
    frontWidth?: number;
    frontHeight?: number;
    backWidth?: number;
    backHeight?: number;
    pictureSize?: string;
    availablePictureSizes?: readonly string[];
  },
  deps?: {
    manipulate?: ManipulateFn;
    sizeOf?: (uri: string) => Promise<number | null>;
  },
): Promise<{
  frontUri: string;
  backUri: string | null;
  capture_aspect_warning?: CaptureAspectWarning;
  frontPhotoSize: PreparedPhotoSize;
  backPhotoSize: PreparedPhotoSize | null;
}> {
  const sizeMeta = {
    pictureSize: input.pictureSize,
    availablePictureSizes: input.availablePictureSizes,
  };
  const front = await prepareScanPhoto(input.frontUri, {
    width: input.frontWidth,
    height: input.frontHeight,
    face: "front",
    ...sizeMeta,
    ...deps,
  });
  const back = input.backUri
    ? await prepareScanPhoto(input.backUri, {
        width: input.backWidth,
        height: input.backHeight,
        face: "back",
        ...sizeMeta,
        ...deps,
      })
    : null;
  const capture_aspect_warning = front.capture_aspect_warning ?? back?.capture_aspect_warning;
  return {
    frontUri: front.uri,
    backUri: back?.uri ?? null,
    frontPhotoSize: front.photo_size,
    backPhotoSize: back?.photo_size ?? null,
    ...(capture_aspect_warning ? { capture_aspect_warning } : {}),
  };
}
