import { describe, expect, it } from "vitest";
import { isEmptyParam, isShotParam } from "./shot-params";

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

  it("treats empty=1 as empty-state shots without seeding demo data", () => {
    expect(isEmptyParam("1")).toBe(true);
    expect(isEmptyParam("true")).toBe(true);
    expect(isEmptyParam(["1"])).toBe(true);
    expect(isEmptyParam(undefined)).toBe(false);
    expect(isEmptyParam("0")).toBe(false);
  });
});
