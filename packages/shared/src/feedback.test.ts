import { describe, expect, it } from "vitest";
import { feedbackInputSchema } from "./feedback";

describe("feedback input", () => {
  it("requires a message, version, and platform and forbids an email field", () => {
    const parsed = feedbackInputSchema.parse({
      message: "Corners look too harsh.",
      category: "feature",
      scan_id: "scan-1",
      app_version: "0.1.0",
      platform: "web",
    });
    expect(parsed.category).toBe("feature");
    expect(feedbackInputSchema.safeParse({ message: "   ", app_version: "0.1.0", platform: "ios" }).success).toBe(
      false,
    );
    expect(feedbackInputSchema.safeParse({ message: "hi", app_version: "0.1.0", platform: "desktop" }).success).toBe(
      false,
    );
    const extra = feedbackInputSchema.safeParse({
      message: "hi",
      app_version: "0.1.0",
      platform: "web",
      email: "alex@example.com",
    });
    expect(extra.success).toBe(true);
    if (extra.success) expect("email" in extra.data).toBe(false);
  });
});
