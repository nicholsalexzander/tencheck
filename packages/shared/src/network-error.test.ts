import { describe, expect, it } from "vitest";
import {
  FRIENDLY_GENERIC,
  FRIENDLY_NETWORK,
  FRIENDLY_OFFLINE,
  FRIENDLY_TIMEOUT,
  FRIENDLY_UNAVAILABLE,
  friendlyNetworkError,
  isRawNetworkMessage,
} from "./network-error";

describe("friendlyNetworkError", () => {
  it("never surfaces raw Network request failed text", () => {
    const mapped = friendlyNetworkError(new Error("Network request failed"));
    expect(mapped.message.toLowerCase()).not.toContain("network request failed");
    expect(mapped.message).toBe(FRIENDLY_NETWORK);
    expect(isRawNetworkMessage("Network request failed")).toBe(true);
  });

  it("maps Failed to fetch and timeout/offline", () => {
    expect(friendlyNetworkError(new Error("Failed to fetch")).message).toBe(FRIENDLY_NETWORK);
    expect(friendlyNetworkError(new Error("timeout of 20000ms exceeded")).message).toBe(FRIENDLY_TIMEOUT);
    expect(friendlyNetworkError(new Error("boom"), { offline: true }).message).toBe(FRIENDLY_OFFLINE);
    expect(friendlyNetworkError(new Error("nope"), { status: 401 }).message).toBe(FRIENDLY_UNAVAILABLE);
    expect(friendlyNetworkError(new Error("mystery")).message).toBe(FRIENDLY_GENERIC);
  });
});
