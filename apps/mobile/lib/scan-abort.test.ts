import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GRADING_CANCEL_HREF, shouldDropInFlightScan, wireParentAbort } from "./scan-abort";

describe("grading cancel", () => {
  it("aborting the controller drops the in-flight scan and rejects the fetch", async () => {
    const controller = new AbortController();
    let fetchAborted = false;
    const pending = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => resolve("stale-grade"), 50_000);
      controller.signal.addEventListener("abort", () => {
        fetchAborted = true;
        clearTimeout(timer);
        const err = new Error("The operation was aborted.");
        err.name = "AbortError";
        reject(err);
      });
    });
    expect(shouldDropInFlightScan(controller.signal)).toBe(false);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchAborted).toBe(true);
    expect(shouldDropInFlightScan(controller.signal)).toBe(true);
    expect(GRADING_CANCEL_HREF).toBe("/");
  });

  it("parent abort aborts the linked request controller", () => {
    const parent = new AbortController();
    const child = new AbortController();
    const dispose = wireParentAbort(child, parent.signal);
    parent.abort();
    expect(child.signal.aborted).toBe(true);
    expect(shouldDropInFlightScan(child.signal)).toBe(true);
    dispose();
  });

  it("puts Back and Try again on the grading screen and error card", () => {
    const grading = readFileSync(fileURLToPath(new URL("../app/grading.tsx", import.meta.url)), "utf8");
    const ui = readFileSync(fileURLToPath(new URL("../components/ui.tsx", import.meta.url)), "utf8");
    const scan = readFileSync(fileURLToPath(new URL("./scan.ts", import.meta.url)), "utf8");
    const api = readFileSync(fileURLToPath(new URL("./api.ts", import.meta.url)), "utf8");
    expect(grading).toContain("label=\"Back\"");
    expect(grading).toContain("onBack={goBack}");
    expect(grading).toContain("GRADING_CANCEL_HREF");
    expect(grading).toContain("shouldDropInFlightScan");
    expect(grading).toContain("submitScanDraft(draft, { run: runScan })");
    expect(grading).not.toContain("runScan(draft, { signal: controller.signal })");
    expect(ui).toContain("onBack");
    expect(ui).toContain("label=\"Try again\"");
    expect(ui).toContain("label=\"Back\"");
    expect(scan).toContain("signal: opts?.signal");
    expect(api).toContain("wireParentAbort");
  });
});
