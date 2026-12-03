import { describe, expect, it } from "vitest";
import {
  parseScanResponseBody,
  remoteScanAccepted,
  remoteScanFailureShape,
} from "./scan-response";

describe("remote scan response contract", () => {
  it("treats a 200 reshoot JSON with an id as success, not an error", () => {
    const json = parseScanResponseBody(
      JSON.stringify({
        id: "scan-1",
        estimate: { reshoot_required: true, retake_reasons: ["precheck_not_card_like"] },
      }),
    );
    expect(remoteScanAccepted(200, json)).toBe(true);
  });

  it("maps a 404 HTML body to not_found, not unknown generic", () => {
    const json = parseScanResponseBody("<!DOCTYPE html><title>Not Found</title>");
    expect(json).toEqual({});
    expect(remoteScanAccepted(404, json)).toBe(false);
    const mapped = remoteScanFailureShape(404, json, "<!DOCTYPE html>");
    expect(mapped.code).toBe("not_found");
    expect(mapped.debug).toBe("upload · HTTP 404 · not_found");
  });

  it("maps a 200 body without id as parse/unparseable", () => {
    const mapped = remoteScanFailureShape(200, {}, "{not json");
    expect(mapped.code).toBe("unparseable");
    expect(mapped.debug).toBe("parse · HTTP 200 · unparseable");
  });
});
