import {
  SCAN_JPEG_QUALITY,
  SCAN_MAX_BYTES_PER_IMAGE,
  SCAN_MAX_LONG_EDGE_PX,
  SCAN_OVERSIZE_LADDER,
  downscaleSize,
} from "@tencheck/shared";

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

export async function prepareScanPhoto(
  uri: string,
  opts?: {
    width?: number;
    height?: number;
    manipulate?: ManipulateFn;
    sizeOf?: (uri: string) => Promise<number | null>;
  },
): Promise<{ uri: string; width?: number; height?: number; bytes?: number | null }> {
  const manipulate = opts?.manipulate ?? defaultManipulate;
  const sizeOf = opts?.sizeOf ?? defaultSizeOf;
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
    return { uri: last.uri, width: last.width, height: last.height, bytes };
  }
  return { uri: result.uri, width: result.width, height: result.height, bytes };
}

export async function prepareScanPhotos(
  input: {
    frontUri: string;
    backUri: string | null;
    frontWidth?: number;
    frontHeight?: number;
    backWidth?: number;
    backHeight?: number;
  },
  deps?: {
    manipulate?: ManipulateFn;
    sizeOf?: (uri: string) => Promise<number | null>;
  },
): Promise<{ frontUri: string; backUri: string | null }> {
  const front = await prepareScanPhoto(input.frontUri, {
    width: input.frontWidth,
    height: input.frontHeight,
    ...deps,
  });
  const back = input.backUri
    ? await prepareScanPhoto(input.backUri, {
        width: input.backWidth,
        height: input.backHeight,
        ...deps,
      })
    : null;
  return { frontUri: front.uri, backUri: back?.uri ?? null };
}
