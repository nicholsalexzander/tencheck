import {
  SCAN_JPEG_QUALITY,
  SCAN_MAX_BYTES_PER_IMAGE,
  SCAN_MAX_LONG_EDGE_PX,
  downscaleSize,
} from "@tencheck/shared";

export type ManipulateAction = { resize: { width?: number; height?: number } };

export type ManipulateFn = (
  uri: string,
  actions: ManipulateAction[],
  opts: { compress: number; format: "jpeg" | "png" },
) => Promise<{ uri: string; width?: number; height?: number }>;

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

async function defaultManipulate(
  uri: string,
  actions: ManipulateAction[],
  opts: { compress: number; format: "jpeg" | "png" },
): Promise<{ uri: string; width?: number; height?: number }> {
  const mod = await import("expo-image-manipulator");
  const format = opts.format === "png" ? mod.SaveFormat.PNG : mod.SaveFormat.JPEG;
  return mod.manipulateAsync(uri, actions, { compress: opts.compress, format });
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
  });
  let bytes = await sizeOf(result.uri);
  if (bytes != null && bytes > SCAN_MAX_BYTES_PER_IMAGE) {
    const tighter = downscaleSize(result.width ?? 1280, result.height ?? 1280, 1280);
    const again = await manipulate(
      result.uri,
      tighter.width >= tighter.height
        ? [{ resize: { width: tighter.width } }]
        : [{ resize: { height: tighter.height } }],
      { compress: 0.55, format: "jpeg" },
    );
    bytes = await sizeOf(again.uri);
    return { uri: again.uri, width: again.width, height: again.height, bytes };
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
