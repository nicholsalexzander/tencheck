import { describe, expect, it } from "vitest";
import { isShotParam } from "./shot-params";

describe("shot params", () => {
  it("treats 1 and true as screenshot mode", () => {
    expect(isShotParam("1")).toBe(true);
    expect(isShotParam("true")).toBe(true);
    expect(isShotParam(["1"])).toBe(true);
  });

  it("does not treat ordinary params as screenshot mode", () => {
    expect(isShotParam("0")).toBe(false);
    expect(isShotParam(undefined)).toBe(false);
    expect(isShotParam("history")).toBe(false);
  });
});
