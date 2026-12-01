import { describe, expect, it } from "vitest";
import { localCalendarDate } from "./date";
import { gengarCgcInput, jordanInput, sampleInput } from "./fixtures";
import { MemoryVaultRepository } from "./memory";
import { historySeries } from "./queries";
import { SampleProvider } from "./providers";
import { VaultService } from "./service";
import type { ValueSnapshot } from "./types";

function vaultAt(iso: string, timeZone = "UTC") {
  return new VaultService(new MemoryVaultRepository(), new SampleProvider(), undefined, {
    timeZone,
    now: () => new Date(iso),
  });
}

describe("refreshIfStale idempotency", () => {
  it("snapshots an empty vault as $0 sample and does not write twice", async () => {
    const vault = vaultAt("2026-11-28T08:00:00.000Z");
    const first = await vault.refreshIfStale();
    expect(first.created).toBe(true);
    expect(first.snapshot.collectionTotal).toBe(0);
    expect(first.snapshot.perItem).toEqual([]);
    expect(first.snapshot.isSample).toBe(true);
    const second = await vault.refreshIfStale();
    expect(second.created).toBe(false);
  });

  it("writes at most one snapshot per local calendar day", async () => {
    const vault = vaultAt("2026-11-28T08:00:00.000Z");
    await vault.save(sampleInput({ scanId: "one" }));

    const first = await vault.refreshIfStale();
    expect(first.created).toBe(true);
    expect(first.date).toBe("2026-11-28");
    expect(first.snapshot.isSample).toBe(true);
    expect(first.snapshot.providerId).toBe("sample");
    expect(first.snapshot.perItem).toHaveLength(1);

    const second = await vault.refreshIfStale(new Date("2026-11-28T23:59:00.000Z"));
    expect(second.created).toBe(false);
    expect(second.snapshot).toEqual(first.snapshot);

    const nextDay = await vault.refreshIfStale(new Date("2026-11-29T00:30:00.000Z"));
    expect(nextDay.created).toBe(true);
    expect(nextDay.date).toBe("2026-11-29");
    expect((await vault.history("all")).map((p) => p.date)).toEqual(["2026-11-28", "2026-11-29"]);
  });

  it("uses the local calendar day, so the same instant can split across time zones", async () => {
    const instant = new Date("2026-03-15T07:00:00.000Z");
    expect(localCalendarDate(instant, "UTC")).toBe("2026-03-15");
    expect(localCalendarDate(instant, "America/Los_Angeles")).toBe("2026-03-15");
    expect(localCalendarDate(new Date("2026-03-15T06:30:00.000Z"), "America/Los_Angeles")).toBe("2026-03-14");
    expect(localCalendarDate(instant, "Pacific/Auckland")).toBe("2026-03-15");

    const la = vaultAt("2026-03-15T06:30:00.000Z", "America/Los_Angeles");
    await la.save(sampleInput({ scanId: "tz" }));
    const laSnap = await la.refreshIfStale();
    expect(laSnap.date).toBe("2026-03-14");

    const laterLa = await la.refreshIfStale(new Date("2026-03-15T08:00:00.000Z"));
    expect(laterLa.created).toBe(true);
    expect(laterLa.date).toBe("2026-03-15");
  });
});

describe("total and history math", () => {
  it("totals live values and charts only real snapshot days", async () => {
    const vault = vaultAt("2026-11-01T12:00:00.000Z");
    await vault.save(sampleInput({ scanId: "c" }));
    await vault.save(jordanInput());
    await vault.save(gengarCgcInput());

    const live = await vault.totalValue();
    const first = await vault.refreshIfStale();
    expect(first.snapshot.collectionTotal).toBe(live);
    expect(first.snapshot.perItem.reduce((s, r) => s + r.value, 0)).toBeCloseTo(live, 6);
  });

  it("history ranges include only snapshot days that exist", () => {
    const snaps: ValueSnapshot[] = [
      { date: "2026-11-01", perItem: [], collectionTotal: 10, providerId: "sample", isSample: true },
      { date: "2026-11-20", perItem: [], collectionTotal: 12, providerId: "sample", isSample: true },
      { date: "2026-11-28", perItem: [], collectionTotal: 15, providerId: "sample", isSample: true },
    ];
    expect(historySeries(snaps, "7d", "2026-11-28").map((p) => p.date)).toEqual(["2026-11-28"]);
    expect(historySeries(snaps, "30d", "2026-11-28").map((p) => p.date)).toEqual([
      "2026-11-01",
      "2026-11-20",
      "2026-11-28",
    ]);
    expect(historySeries(snaps, "all", "2026-11-28")).toHaveLength(3);
    expect(historySeries(snaps, "90d", "2026-11-28").every((p) => p.isSample)).toBe(true);
  });

  it("live total drops after soft delete; snapshots stay as taken", async () => {
    const vault = vaultAt("2026-11-28T12:00:00.000Z");
    const a = await vault.save(sampleInput({ scanId: "a" }));
    await vault.save(jordanInput());
    const snap = await vault.refreshIfStale();
    const before = await vault.totalValue();
    await vault.remove(a.id);
    const after = await vault.totalValue();
    expect(after).toBeLessThan(before);
    expect((await vault.history("all"))[0]!.total).toBe(snap.snapshot.collectionTotal);
  });
});
