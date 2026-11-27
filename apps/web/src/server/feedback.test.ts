import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FEEDBACK_RATE_LIMIT } from "@tencheck/shared";
import { openDb, type DbHandles } from "./db";
import { listEvents } from "./events";
import { FeedbackRateLimitError, FeedbackValidationError, listFeedback, submitFeedback } from "./feedback";

let handles: DbHandles | null = null;
let tmp = "";

function setup() {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tencheck-fb-"));
  handles = openDb(path.join(tmp, "t.sqlite"));
  return handles;
}

afterEach(() => {
  handles?.sqlite.close();
  handles = null;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

const base = {
  message: "The 8–9 range felt high for that corner.",
  category: "billing" as const,
  scan_id: "scan-abc",
  app_version: "0.1.0",
  platform: "web" as const,
};

describe("feedback API", () => {
  it("stores a row and emits feedback_submitted without an email", async () => {
    const db = setup();
    const { id } = await submitFeedback(db, "device-fb", { ...base, email: "nope@example.com" });
    const rows = await listFeedback(db);
    expect(rows[0]?.id).toBe(id);
    expect(rows[0]?.message).toMatch(/corner/);
    expect(rows[0]?.category).toBe("billing");
    expect(rows[0]?.scan_id).toBe("scan-abc");
    expect(rows[0]?.platform).toBe("web");
    expect(JSON.stringify(rows[0])).not.toMatch(/@example.com/);
    const events = await listEvents(db.db, 20);
    const submitted = events.find((e) => e.event_name === "feedback_submitted");
    expect(submitted?.user_id).toBeTruthy();
    expect(submitted?.ts).toBeTruthy();
    expect(submitted?.scan_id).toBe("scan-abc");
    expect(submitted?.props).toMatchObject({
      category: "billing",
      app_version: "0.1.0",
    });
    expect(submitted?.props).not.toHaveProperty("platform");
  });

  it("rejects an empty message and an unknown category", async () => {
    const db = setup();
    await expect(submitFeedback(db, "device-fb", { ...base, message: "  " })).rejects.toBeInstanceOf(
      FeedbackValidationError,
    );
    await expect(submitFeedback(db, "device-fb", { ...base, category: "urgent" })).rejects.toBeInstanceOf(
      FeedbackValidationError,
    );
  });

  it("rate-limits repeat submissions from the same user", async () => {
    const db = setup();
    for (let i = 0; i < FEEDBACK_RATE_LIMIT; i++) {
      await submitFeedback(db, "device-fb", { ...base, message: `note ${i}` });
    }
    await expect(submitFeedback(db, "device-fb", { ...base, message: "one more" })).rejects.toBeInstanceOf(
      FeedbackRateLimitError,
    );
    await expect(submitFeedback(db, "device-other", { ...base, message: "other device" })).resolves.toMatchObject({
      id: expect.any(String),
    });
  });
});
