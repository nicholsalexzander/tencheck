import { describe, expect, it } from "vitest";
import {
  FRIENDLY_GENERIC,
  FRIENDLY_NETWORK,
  FRIENDLY_OFFLINE,
  FRIENDLY_TIMEOUT,
  FRIENDLY_UNAVAILABLE,
} from "./network-error";
import { notACardUserMessage, retakeUserMessage } from "./grading/grade-rules";
import {
  FRIENDLY_BAD_REQUEST,
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_PAYLOAD_TOO_LARGE,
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
    expect(mapScanFailure({ status: 504 }).message).toBe(FRIENDLY_TIMEOUT);
    expect(mapScanFailure({ status: 429 }).message).toBe(FRIENDLY_GRADING_BUSY);
    expect(mapScanFailure({ status: 503, body: { code: "grading_busy" } }).code).toBe("grading_busy");
    expect(mapScanFailure({ status: 503, body: { error: "grading_unavailable" } }).code).toBe(
      "unavailable",
    );
    expect(mapScanFailure({ status: 503, body: { error: "grading_unavailable" } }).message).toBe(
      FRIENDLY_UNAVAILABLE,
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
    expect(holder.message).toMatch(/toploader|slab/i);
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

  it("keeps a generic fallback when nothing matches", () => {
    const mapped = mapScanFailure({ status: 418, err: new Error("scan failed") });
    expect(mapped.code).toBe("unknown");
    expect(mapped.message).toBe(FRIENDLY_GENERIC);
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
