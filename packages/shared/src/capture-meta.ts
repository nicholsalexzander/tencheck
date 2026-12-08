import { z } from "zod";

/** Multipart field on POST /api/scans. Telemetry only — never used for crop or grade. */
export const CAPTURE_META_FIELD = "capture_meta";
/** Alternate per-face fields; accepted if `capture_meta` is absent. */
export const CAPTURE_META_FRONT_FIELD = "capture_meta_front";
export const CAPTURE_META_BACK_FIELD = "capture_meta_back";

/** Drop the whole payload rather than truncate mid-object. ~1.5KB typical, 8KB ceiling. */
export const CAPTURE_META_JSON_MAX_BYTES = 8192;

export const CAPTURE_SOURCES = [
  "live_finder_auto",
  "live_finder_manual",
  "expo_camera_fallback",
  "library",
] as const;
export type CaptureSource = (typeof CAPTURE_SOURCES)[number];

const finite = z.number().finite();
const px = finite.gte(0).lte(100_000);
const pct = finite.gte(-100).lte(200);
const unit = finite.gte(-4).lte(5);
const zoom = finite.gte(0).lte(32);
const mm = finite.gte(0).lte(20_000);
const conf = finite.gte(0).lte(1);
const shortLabel = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9._,+ -]+$/);

const sizeSchema = z
  .object({
    w: px,
    h: px,
  })
  .strip();

const pointSchema = z
  .object({
    x: unit,
    y: unit,
  })
  .strip();

const quadPhotoSchema = z
  .object({
    tl: pointSchema,
    tr: pointSchema,
    br: pointSchema,
    bl: pointSchema,
  })
  .strip();

const zoomSchema = z
  .object({
    applied: zoom,
    computed: zoom,
    clamped: zoom,
    lens: shortLabel,
    min_focus_distance_mm: mm,
    model: shortLabel,
  })
  .strip();

const lockSchema = z
  .object({
    margin_left_pct: pct,
    margin_right_pct: pct,
    margin_top_pct: pct,
    margin_bottom_pct: pct,
    card_height_pct: pct,
    aspect_error_pct: pct,
    confidence: conf,
    margin_ok: z.boolean(),
    height_ok: z.boolean(),
  })
  .strip();

const framingSchema = z
  .object({
    preview_w: px,
    preview_h: px,
    preview_aspect: finite.gt(0).lte(8),
    photo_w: px,
    photo_h: px,
    photo_aspect: finite.gt(0).lte(8),
    quad_photo: quadPhotoSchema.optional(),
  })
  .strip();

const photoSizeSchema = z
  .object({
    before: sizeSchema.nullable().optional(),
    after: sizeSchema.nullable().optional(),
  })
  .strip();

export const captureMetaFaceSchema = z
  .object({
    source: z.enum(CAPTURE_SOURCES),
    zoom: zoomSchema.optional(),
    lock: lockSchema.optional(),
    framing: framingSchema.optional(),
    photo_size: photoSizeSchema.optional(),
  })
  .strip();

const versionLabel = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[A-Za-z0-9._+-]+$/);

export const captureMetaSchema = z
  .object({
    front: captureMetaFaceSchema.optional(),
    back: captureMetaFaceSchema.optional(),
    app_version: versionLabel.optional(),
    app_build: versionLabel.optional(),
  })
  .strip();

export type CaptureMetaFace = z.infer<typeof captureMetaFaceSchema>;
export type CaptureMeta = z.infer<typeof captureMetaSchema>;
export type CaptureMetaLock = z.infer<typeof lockSchema>;
export type CaptureMetaZoom = z.infer<typeof zoomSchema>;
export type CaptureMetaFraming = z.infer<typeof framingSchema>;
export type CaptureMetaPhotoSize = z.infer<typeof photoSizeSchema>;
export type CaptureMetaQuadPhoto = z.infer<typeof quadPhotoSchema>;

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function parseFace(value: unknown): CaptureMetaFace | undefined {
  const rec = asRecord(value);
  if (!rec) return undefined;
  const source = z.enum(CAPTURE_SOURCES).safeParse(rec.source);
  if (!source.success) return undefined;
  const face: CaptureMetaFace = { source: source.data };
  const zoom = zoomSchema.safeParse(rec.zoom);
  if (zoom.success) face.zoom = zoom.data;
  const lock = lockSchema.safeParse(rec.lock);
  if (lock.success) face.lock = lock.data;
  const framing = framingSchema.safeParse(rec.framing);
  if (framing.success) face.framing = framing.data;
  const photo_size = photoSizeSchema.safeParse(rec.photo_size);
  if (photo_size.success) face.photo_size = photo_size.data;
  return face;
}

function emptyMeta(meta: CaptureMeta): boolean {
  return !meta.front && !meta.back && !meta.app_version && !meta.app_build;
}

/**
 * Strict capture telemetry. Unknown keys are dropped. Oversized, invalid, or
 * empty payloads become `null`. Never throws.
 */
export function parseCaptureMetaJson(raw: unknown): CaptureMeta | null {
  try {
    let value = raw;
    if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed || utf8Bytes(trimmed) > CAPTURE_META_JSON_MAX_BYTES) return null;
      value = parseJson(trimmed);
      if (value === undefined) return null;
    }
    const rec = asRecord(value);
    if (!rec) return null;
    const envelope = z
      .object({
        front: z.unknown().optional(),
        back: z.unknown().optional(),
        app_version: z.unknown().optional(),
        app_build: z.unknown().optional(),
      })
      .strip()
      .safeParse(rec);
    if (!envelope.success) return null;
    const app_version = versionLabel.safeParse(envelope.data.app_version);
    const app_build = versionLabel.safeParse(envelope.data.app_build);
    const front = parseFace(envelope.data.front);
    const back = parseFace(envelope.data.back);
    const meta: CaptureMeta = {
      ...(front ? { front } : {}),
      ...(back ? { back } : {}),
      ...(app_version.success ? { app_version: app_version.data } : {}),
      ...(app_build.success ? { app_build: app_build.data } : {}),
    };
    if (emptyMeta(meta)) return null;
    const encoded = JSON.stringify(meta);
    if (utf8Bytes(encoded) > CAPTURE_META_JSON_MAX_BYTES) return null;
    return meta;
  } catch {
    return null;
  }
}

export function captureMetaJson(meta: CaptureMeta): string | null {
  const parsed = parseCaptureMetaJson(meta);
  if (!parsed) return null;
  return JSON.stringify(parsed);
}

function formString(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === "string" && value.trim() ? value : null;
}

/**
 * Read optional capture telemetry from a scan upload. Accepts one JSON object
 * (`capture_meta`) or per-face fields. Invalid input is ignored, never a 400.
 */
export function parseCaptureMetaFromForm(form: FormData): CaptureMeta | null {
  const combined = formString(form, CAPTURE_META_FIELD);
  if (combined) return parseCaptureMetaJson(combined);
  const frontRaw = formString(form, CAPTURE_META_FRONT_FIELD);
  const backRaw = formString(form, CAPTURE_META_BACK_FIELD);
  if (!frontRaw && !backRaw) return null;
  return parseCaptureMetaJson({
    ...(frontRaw ? { front: parseJson(frontRaw) } : {}),
    ...(backRaw ? { back: parseJson(backRaw) } : {}),
  });
}
