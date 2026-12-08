import { describe, expect, it } from "vitest";
import {
  CAPTURE_META_FIELD,
  CAPTURE_META_FRONT_FIELD,
  CAPTURE_META_JSON_MAX_BYTES,
  captureMetaJson,
  parseCaptureMetaFromForm,
  parseCaptureMetaJson,
} from "./capture-meta";

const face = {
  source: "live_finder_auto" as const,
  zoom: {
    applied: 2.5,
    computed: 2.8,
    clamped: 2.5,
    lens: "builtInWideAngleCamera",
    min_focus_distance_mm: 150,
    model: "iPhone14,5",
  },
  lock: {
    margin_left_pct: 12.1,
    margin_right_pct: 11.8,
    margin_top_pct: 10,
    margin_bottom_pct: 10.2,
    card_height_pct: 79.8,
    aspect_error_pct: 2.4,
    confidence: 0.91,
    margin_ok: true,
    height_ok: true,
  },
  framing: {
    preview_w: 393,
    preview_h: 524,
    preview_aspect: 0.75,
    photo_w: 3024,
    photo_h: 4032,
    photo_aspect: 0.75,
    quad_photo: {
      tl: { x: 0.21, y: 0.1 },
      tr: { x: 0.79, y: 0.1 },
      br: { x: 0.79, y: 0.9 },
      bl: { x: 0.21, y: 0.9 },
    },
  },
  photo_size: {
    before: { w: 3024, h: 4032 },
    after: { w: 1800, h: 2400 },
  },
};

describe("parseCaptureMetaJson", () => {
  it("accepts a full face payload and drops unknown keys", () => {
    const parsed = parseCaptureMetaJson({
      app_version: "0.1.0",
      app_build: "20",
      user_id: "should-drop",
      device_id: "also-drop",
      corners: { topLeft: { x: 0, y: 0 } },
      capture_hint: { version: 1 },
      front: {
        ...face,
        hint: { corners: { topLeft: { x: 0.1, y: 0.1 } } },
        user_id: "nope",
      },
    });
    expect(parsed).toEqual({
      app_version: "0.1.0",
      app_build: "20",
      front: face,
    });
    expect(JSON.stringify(parsed)).not.toMatch(/user_id|device_id|capture_hint|"corners"/);
  });

  it("returns null for missing, empty, invalid JSON, or oversize payloads", () => {
    expect(parseCaptureMetaJson(undefined)).toBeNull();
    expect(parseCaptureMetaJson("{}")).toBeNull();
    expect(parseCaptureMetaJson("{not json")).toBeNull();
    expect(parseCaptureMetaJson("x".repeat(CAPTURE_META_JSON_MAX_BYTES + 1))).toBeNull();
    expect(parseCaptureMetaJson({ front: { source: "not-a-source" } })).toBeNull();
  });

  it("keeps a valid face when the other face is malformed", () => {
    const parsed = parseCaptureMetaJson({
      front: face,
      back: { source: "nope", lock: { margin_ok: "yes" } },
    });
    expect(parsed).toEqual({ front: face });
  });

  it("keeps source when a nested object is invalid", () => {
    const parsed = parseCaptureMetaJson({
      front: { source: "library", zoom: { applied: "n/a" }, lock: { margin_ok: "yes" } },
    });
    expect(parsed).toEqual({ front: { source: "library" } });
  });

  it("rejects labels that look like URLs or emails", () => {
    expect(
      parseCaptureMetaJson({
        front: {
          source: "library",
          zoom: {
            applied: 1,
            computed: 1,
            clamped: 1,
            lens: "https://example.com",
            min_focus_distance_mm: 1,
            model: "iPhone14,5",
          },
        },
      }),
    ).toEqual({ front: { source: "library" } });
    expect(parseCaptureMetaJson({ app_version: "user@example.com" })).toBeNull();
  });
});

describe("parseCaptureMetaFromForm", () => {
  it("reads capture_meta or per-face fields, and ignores a missing field", () => {
    const combined = new FormData();
    combined.append(CAPTURE_META_FIELD, JSON.stringify({ front: face, app_build: "20" }));
    expect(parseCaptureMetaFromForm(combined)).toEqual({ front: face, app_build: "20" });

    const split = new FormData();
    split.append(CAPTURE_META_FRONT_FIELD, JSON.stringify(face));
    expect(parseCaptureMetaFromForm(split)?.front).toEqual(face);

    expect(parseCaptureMetaFromForm(new FormData())).toBeNull();
  });
});

describe("captureMetaJson", () => {
  it("round-trips a stripped payload", () => {
    const json = captureMetaJson({ front: face, extra: true } as never);
    expect(json).toBe(JSON.stringify({ front: face }));
  });
});
