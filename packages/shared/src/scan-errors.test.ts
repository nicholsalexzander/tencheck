import { describe, expect, it } from "vitest";
import {
  FRIENDLY_GENERIC,
  FRIENDLY_NETWORK,
  FRIENDLY_OFFLINE,
  FRIENDLY_TIMEOUT,
} from "./network-error";
import { notACardUserMessage, retakeUserMessage } from "./grading/grade-rules";
import {
  FRIENDLY_BAD_REQUEST,
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_GRADING_UNAVAILABLE,
  FRIENDLY_PAYLOAD_TOO_LARGE,
  FRIENDLY_PHOTO_TOO_SMALL,
  FRIENDLY_UPLOAD,
  PhotoTooSmallError,
  mapScanFailure,
  scanErrorBody,
  scanErrorCodeFromHttp,
} from "./scan-errors";

describe("scan error mapping", () => {
  it("maps payload too large from status, Vercel text, and JSON code", () => {
    expect(scanErrorCodeFromHttp(413)).toBe("payload_too_large");
    expect(scanErrorCodeFromHttp(413, null, "FUNCTION_PAYLOAD_TOO_LARGE")).toBe("payload_too_large");
    expect(scanErrorCodeFromHttp(400, { code: "payload_too_large" })).toBe("payload_too_large");
    expect(mapScanFailure({ status: 413, err: new Error("scan failed") }).message).toBe(
      FRIENDLY_PAYLOAD_TOO_LARGE,
    );
    expect(mapScanFailure({ status: 413, rawText: "FUNCTION_PAYLOAD_TOO_LARGE" }).code).toBe(
      "payload_too_large",
    );
  });

  it("maps timeout, grading busy / quota, offline, and network", () => {
    expect(FRIENDLY_GRADING_BUSY).toBe("Grading is busy, try again shortly");
    expect(mapScanFailure({ status: 504 }).message).toBe(FRIENDLY_TIMEOUT);
    expect(mapScanFailure({ status: 429 }).message).toBe(FRIENDLY_GRADING_BUSY);
    expect(
      mapScanFailure({
        status: 503,
        body: { code: "grading_busy", message: FRIENDLY_GRADING_BUSY },
      }).message,
    ).toBe("Grading is busy, try again shortly");
    expect(mapScanFailure({ status: 503, body: { code: "grading_busy" } }).code).toBe("grading_busy");
    expect(mapScanFailure({ status: 503, body: { error: "grading_unavailable" } }).code).toBe(
      "grading_unavailable",
    );
    expect(mapScanFailure({ status: 503, body: { error: "grading_unavailable" } }).message).toBe(
      FRIENDLY_GRADING_UNAVAILABLE,
    );
    expect(mapScanFailure({ offline: true }).message).toBe(FRIENDLY_OFFLINE);
    expect(mapScanFailure({ err: new Error("Network request failed") }).message).toBe(FRIENDLY_NETWORK);
  });

  it("maps not-a-card and holder retake codes to the JSON user_message", () => {
    const notCard = mapScanFailure({ status: 422, body: { code: "not_a_card" } });
    expect(notCard.code).toBe("not_a_card");
    expect(notCard.message).toBe(notACardUserMessage());
    expect(notCard.message).toMatch(/loose trading card/);

    const holder = mapScanFailure({
      status: 422,
      body: { code: "retake", reasons: ["precheck_holder"] },
    });
    expect(holder.code).toBe("retake");
    expect(holder.message).toBe(retakeUserMessage(["precheck_holder"]));
    expect(holder.message).toMatch(/holder or sleeve/i);
  });

  it("maps fallback grading_unavailable on 400/404/500 without retake or generic fallthrough", () => {
    for (const status of [400, 404, 500]) {
      const mapped = mapScanFailure({
        status,
        body: {
          code: "grading_unavailable",
          error: "grading_unavailable",
          message: FRIENDLY_GRADING_UNAVAILABLE,
        },
      });
      expect(mapped.code).toBe("grading_unavailable");
      expect(mapped.message).toBe(FRIENDLY_GRADING_UNAVAILABLE);
      expect(mapped.message).not.toMatch(/retake/i);
      expect(mapped.message).not.toBe(FRIENDLY_GENERIC);
      expect(mapped.message).not.toBe(FRIENDLY_BAD_REQUEST);
    }
  });

  it("maps 400 to bad_request copy and passes server code through", () => {
    const mapped = mapScanFailure({ status: 400, err: new Error("scan failed") });
    expect(mapped.code).toBe("bad_request");
    expect(mapped.message).toBe(FRIENDLY_BAD_REQUEST);
    expect(
      mapScanFailure({
        status: 400,
        body: { code: "payload_too_large", error: "payload_too_large", message: FRIENDLY_PAYLOAD_TOO_LARGE },
      }).code,
    ).toBe("payload_too_large");
  });

  it("keeps a generic fallback when nothing matches, with a debug line", () => {
    const mapped = mapScanFailure({ status: 418, err: new Error("scan failed") });
    expect(mapped.code).toBe("unknown");
    expect(mapped.message).toBe(FRIENDLY_GENERIC);
    expect(mapped.debug).toBe("upload · HTTP 418 · unknown · Error: scan failed");
  });

  it("maps 404 HTML and unparseable 2xx bodies instead of silent generic", () => {
    const missing = mapScanFailure({
      status: 404,
      rawText: "<!DOCTYPE html>",
      err: new Error("scan failed"),
    });
    expect(missing.code).toBe("not_found");
    expect(missing.debug).toBe("upload · HTTP 404 · not_found");

    const unparseable = mapScanFailure({
      status: 200,
      body: {},
      rawText: "{",
      stage: "parse",
      err: new Error("missing id"),
    });
    expect(unparseable.code).toBe("unparseable");
    expect(unparseable.debug).toBe("parse · HTTP 200 · unparseable");
  });

  it("maps a too-small capture to retake copy with the measured size in debug", () => {
    const mapped = mapScanFailure({
      stage: "prepare",
      err: new PhotoTooSmallError(480, 640),
    });
    expect(mapped.code).toBe("retake");
    expect(mapped.message).toBe(FRIENDLY_PHOTO_TOO_SMALL);
    expect(mapped.debug).toMatch(/480x640/);
    expect(mapped.debug).toMatch(/prepare/);
  });

  it("maps prepare throws to prepare_failed, not unknown generic", () => {
    const mapped = mapScanFailure({
      stage: "prepare",
      err: new Error("File 'file:///tmp/IMG_1.HEIC' is not readable"),
    });
    expect(mapped.code).toBe("prepare_failed");
    expect(mapped.debug).toBe("prepare · heic");
  });

  it("keeps the sanitized manipulator message on a generic prepare_failed debug line", () => {
    const err = new TypeError("Cannot read properties of undefined (reading 'JPEG')");
    const mapped = mapScanFailure({ stage: "prepare", err });
    expect(mapped.code).toBe("prepare_failed");
    expect(mapped.debug).toBe(
      "prepare · prepare_failed · TypeError: Cannot read properties of undefined (reading 'JPEG')",
    );
  });

  it("maps Unsupported FormDataPart to upload_failed with the thrown message", () => {
    const err = new Error("Unsupported FormDataPart implementation");
    const mapped = mapScanFailure({ stage: "upload", err });
    expect(mapped.code).toBe("upload_failed");
    expect(mapped.message).toBe(FRIENDLY_UPLOAD);
    expect(mapped.message).not.toBe(FRIENDLY_GENERIC);
    expect(mapped.debug).toBe("upload · upload_failed · Error: Unsupported FormDataPart implementation");
  });

  it("maps Creating blobs from ArrayBuffer to upload_failed, not unknown", () => {
    const err = new Error(
      "Creating blobs from 'ArrayBuffer' and 'ArrayBufferView' are not supported",
    );
    const mapped = mapScanFailure({ stage: "upload", err });
    expect(mapped.code).toBe("upload_failed");
    expect(mapped.message).toBe(FRIENDLY_UPLOAD);
    expect(mapped.debug).toContain("Creating blobs from");
    expect(mapped.debug).toMatch(/^upload · upload_failed ·/);
  });

  it("never returns a bare generic debug line for a non-HTTP throw", () => {
    const mapped = mapScanFailure({ stage: "grade", err: new Error("boom") });
    expect(mapped.code).toBe("unknown");
    expect(mapped.message).toBe(FRIENDLY_GENERIC);
    expect(mapped.debug).toContain("boom");
    expect(mapped.debug).not.toBe("grade · unknown");
  });

  it("maps post-success client throws as unknown with sanitized err", () => {
    const err = new TypeError("Cannot read properties of undefined (reading 'kind')");
    const mapped = mapScanFailure({ stage: "grade", err });
    expect(mapped.code).toBe("unknown");
    expect(mapped.message).toBe(FRIENDLY_GENERIC);
    expect(mapped.debug).toBe(
      "grade · unknown · TypeError: Cannot read properties of undefined (reading 'kind')",
    );
  });

  it("maps a parse-stage throw without HTTP status as unknown, not unparseable", () => {
    const err = new TypeError("Cannot read properties of null (reading 'low')");
    const mapped = mapScanFailure({ stage: "parse", err });
    expect(mapped.code).toBe("unknown");
    expect(mapped.debug).toBe(
      "parse · unknown · TypeError: Cannot read properties of null (reading 'low')",
    );
  });

  it("builds a stable JSON body the app can map", () => {
    const body = scanErrorBody("payload_too_large");
    expect(body).toEqual({
      code: "payload_too_large",
      error: "payload_too_large",
      message: FRIENDLY_PAYLOAD_TOO_LARGE,
    });
  });
});
