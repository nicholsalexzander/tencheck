import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getDataDir, getDatabasePath } from "./db";

const KEYS = ["DATA_DIR", "DATABASE_PATH", "VERCEL"] as const;

const original = Object.fromEntries(
  KEYS.map((key) => [key, process.env[key]]),
) as Record<(typeof KEYS)[number], string | undefined>;

function clearEnv() {
  for (const key of KEYS) delete process.env[key];
}

afterEach(() => {
  clearEnv();
  for (const key of KEYS) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

describe("getDataDir", () => {
  it("defaults to /tmp/tencheck on Vercel when DATA_DIR and DATABASE_PATH are unset", () => {
    clearEnv();
    process.env.VERCEL = "1";
    expect(getDataDir()).toBe("/tmp/tencheck");
    expect(getDatabasePath()).toBe(path.join("/tmp/tencheck", "tencheck.sqlite"));
  });

  it("prefers DATA_DIR even on Vercel", () => {
    clearEnv();
    process.env.VERCEL = "1";
    process.env.DATA_DIR = "/custom/data";
    expect(getDataDir()).toBe("/custom/data");
  });

  it("uses cwd/.data when VERCEL is unset", () => {
    clearEnv();
    expect(getDataDir()).toBe(path.join(process.cwd(), ".data"));
  });
});
