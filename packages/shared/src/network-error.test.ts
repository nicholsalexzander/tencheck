import { describe, expect, it } from "vitest";
import {
  FRIENDLY_GENERIC,
  FRIENDLY_NETWORK,
  FRIENDLY_OFFLINE,
  FRIENDLY_TIMEOUT,
  FRIENDLY_UNAVAILABLE,
  friendlyNetworkError,
  isRawNetworkMessage,
  sanitizeThrownError,
  scanDebugLine,
} from "./network-error";

describe("friendlyNetworkError", () => {
  it("never surfaces raw Network request failed text", () => {
    const mapped = friendlyNetworkError(new Error("Network request failed"));
    expect(mapped.message.toLowerCase()).not.toContain("network request failed");
    expect(mapped.message).toBe(FRIENDLY_NETWORK);
    expect(mapped.debug).toBe("grade · network");
    expect(isRawNetworkMessage("Network request failed")).toBe(true);
  });

  it("maps Failed to fetch and timeout/offline", () => {
    expect(friendlyNetworkError(new Error("Failed to fetch")).message).toBe(FRIENDLY_NETWORK);
    expect(friendlyNetworkError(new Error("timeout of 20000ms exceeded")).message).toBe(FRIENDLY_TIMEOUT);
    expect(friendlyNetworkError(new Error("timeout of 20000ms exceeded")).debug).toBe("grade · timeout");
    expect(friendlyNetworkError(new Error("boom"), { offline: true }).message).toBe(FRIENDLY_OFFLINE);
    expect(friendlyNetworkError(new Error("nope"), { status: 401 }).message).toBe(FRIENDLY_UNAVAILABLE);
    expect(friendlyNetworkError(new Error("mystery")).message).toBe(FRIENDLY_GENERIC);
  });

  it("puts a sanitized name/message on unknown debug lines", () => {
    const mapped = friendlyNetworkError(new TypeError("Cannot read properties of undefined (reading 'kind')"), {
      stage: "grade",
    });
    expect(mapped.code).toBe("unknown");
    expect(mapped.message).toBe(FRIENDLY_GENERIC);
    expect(mapped.debug).toBe(
      "grade · unknown · TypeError: Cannot read properties of undefined (reading 'kind')",
    );
  });
});

describe("sanitizeThrownError", () => {
  it("strips file URIs and keeps a short name + message", () => {
    expect(sanitizeThrownError(new Error("File 'file:///var/mobile/IMG_1.HEIC' is not readable"))).toBe(
      "Error: File '[uri]' is not readable",
    );
    const long = new Error("x".repeat(200));
    expect(sanitizeThrownError(long).length).toBeLessThanOrEqual(90);
  });
});

describe("scanDebugLine", () => {
  it("formats stage, HTTP status, and code", () => {
    expect(scanDebugLine({ stage: "upload", status: 404, code: "not_found" })).toBe(
      "upload · HTTP 404 · not_found",
    );
    expect(scanDebugLine({ stage: "upload", noResponse: "network" })).toBe("upload · network");
    expect(
      scanDebugLine({
        stage: "parse",
        status: 200,
        code: "unknown",
        thrown: new Error("missing id"),
      }),
    ).toBe("parse · HTTP 200 · unknown · Error: missing id");
  });
});
