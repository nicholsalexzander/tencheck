import { describe, expect, it } from "vitest";
import { scanErrorBody } from "@tencheck/shared";
import { POST } from "./route";

describe("scans route payload guard", () => {
  it("returns a 413 JSON body when Content-Length exceeds the cap, without grading", async () => {
    const request = new Request("http://localhost/api/scans", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=----test",
        "content-length": "4500000",
      },
    });
    const res = await POST(request);
    expect(res.status).toBe(413);
    const json = (await res.json()) as { code?: string; error?: string; message?: string };
    expect(json.code).toBe("payload_too_large");
    expect(json.error).toBe("payload_too_large");
    expect(json.message).toBe(scanErrorBody("payload_too_large").message);
  });
});
