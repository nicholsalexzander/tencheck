import { afterEach, describe, expect, it } from "vitest";
import { bearerTokenMatches, cronSecretAuthorized, adminCaptureTokenAuthorized } from "./failed-scan-auth";

const KEYS = ["CRON_SECRET", "FAILED_SCAN_CAPTURE_TOKEN"] as const;
const original = Object.fromEntries(KEYS.map((k) => [k, process.env[k]])) as Record<
  (typeof KEYS)[number],
  string | undefined
>;

afterEach(() => {
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("bearerTokenMatches", () => {
  it("accepts an exact Bearer token and rejects missing or wrong values", () => {
    const secret = "s3cret-value-aaaaaaaa";
    expect(bearerTokenMatches(`Bearer ${secret}`, secret)).toBe(true);
    expect(bearerTokenMatches(`bearer ${secret}`, secret)).toBe(true);
    expect(bearerTokenMatches(`Bearer ${secret} `, secret)).toBe(true);
    expect(bearerTokenMatches(null, secret)).toBe(false);
    expect(bearerTokenMatches(`Bearer ${secret}`, undefined)).toBe(false);
    expect(bearerTokenMatches("Bearer", secret)).toBe(false);
    expect(bearerTokenMatches(`Bearer ${secret}x`, secret)).toBe(false);
    expect(bearerTokenMatches("Bearer short", secret)).toBe(false);
    expect(bearerTokenMatches(`Token ${secret}`, secret)).toBe(false);
    expect(bearerTokenMatches("Bearer x", "yyyyyyyyyyyyyyyyyyyy")).toBe(false);
  });
});

describe("cron and admin authorizers", () => {
  it("cron rejects when CRON_SECRET is missing or the header is wrong", () => {
    delete process.env.CRON_SECRET;
    const req = new Request("http://localhost/api/cron/failed-scan-captures", {
      headers: { authorization: "Bearer anything-long-enough" },
    });
    expect(cronSecretAuthorized(req)).toBe(false);
    process.env.CRON_SECRET = "cron-secret-bbbbbbbb";
    expect(cronSecretAuthorized(req)).toBe(false);
    expect(
      cronSecretAuthorized(
        new Request("http://localhost/api/cron/failed-scan-captures", {
          headers: { authorization: "Bearer cron-secret-bbbbbbbb" },
        }),
      ),
    ).toBe(true);
  });

  it("admin rejects when FAILED_SCAN_CAPTURE_TOKEN is missing or wrong", () => {
    delete process.env.FAILED_SCAN_CAPTURE_TOKEN;
    const req = new Request("http://localhost/api/admin/failed-scan-captures", {
      headers: { authorization: "Bearer anything-long-enough" },
    });
    expect(adminCaptureTokenAuthorized(req)).toBe(false);
    process.env.FAILED_SCAN_CAPTURE_TOKEN = "admin-token-cccccccc";
    expect(adminCaptureTokenAuthorized(req)).toBe(false);
    expect(
      adminCaptureTokenAuthorized(
        new Request("http://localhost/api/admin/failed-scan-captures", {
          headers: { authorization: "Bearer admin-token-cccccccc" },
        }),
      ),
    ).toBe(true);
  });
});
