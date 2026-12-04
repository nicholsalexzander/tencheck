import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRADER_KEY,
  graderForScan,
  memoryStore,
  readDefaultGrader,
  writeDefaultGrader,
} from "./grader-prefs";

describe("grader picker persistence", () => {
  it("defaults to PSA when nothing is stored", async () => {
    const store = memoryStore();
    expect(await readDefaultGrader(store)).toBe("PSA");
  });

  it("persists the capture-screen picker choice as the default across reads", async () => {
    const store = memoryStore();
    expect(await writeDefaultGrader(store, "CGC")).toBe("CGC");
    expect(store.data[DEFAULT_GRADER_KEY]).toBe("CGC");
    expect(await readDefaultGrader(store)).toBe("CGC");
    await writeDefaultGrader(store, "SGC");
    expect(await readDefaultGrader(store)).toBe("SGC");
  });

  it("ignores junk stored values and falls back to PSA", async () => {
    const store = memoryStore({ [DEFAULT_GRADER_KEY]: "BGS" });
    expect(await readDefaultGrader(store)).toBe("PSA");
  });
});

describe("per-scan grader override", () => {
  it("uses the scan override when set", () => {
    expect(graderForScan("SGC", "PSA")).toBe("SGC");
    expect(graderForScan("CGC", "SGC")).toBe("CGC");
  });

  it("falls back to the persisted default when the scan has no override", () => {
    expect(graderForScan(undefined, "CGC")).toBe("CGC");
    expect(graderForScan(null, "SGC")).toBe("SGC");
  });

  it("ignores an invalid override so the saved default still applies", () => {
    expect(graderForScan("BGS", "CGC")).toBe("CGC");
  });

  it("lands on PSA when both override and default are missing", () => {
    expect(graderForScan(undefined, undefined)).toBe("PSA");
  });
});
