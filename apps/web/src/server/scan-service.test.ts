import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  FRIENDLY_GRADING_BUSY,
  FRIENDLY_GRADING_UNAVAILABLE,
  INVALID_GRADER_MESSAGE,
  STUB_MODEL_VERSION,
  UNIDENTIFIED_CARD_NAME,
} from "@tencheck/shared";
import { openDb, type DbHandles } from "./db";
import { listEvents } from "./events";
import { GradingUnavailableError, HybridGradingProvider } from "./grading";
import { tinyPng } from "./image-meta";
import { syntheticCardPng } from "./grading/cv/synthetic";
import { createMemoryScanStore, type ScanStore } from "./scan-store";
import { logScanRequest, withScanLogContext } from "./scan-request-log";
import {
  createScan,
  getMe,
  getScan,
  InvalidGraderError,
  NotFoundError,
  PaywallError,
  purchasePlan,
  setDefaultGrader,
  startScanJob,
} from "./scan-service";

// These tests grade the standard synthetic card, which has a flat white border. The sleeve-band rule
// flags that like a sleeve (CALIBRATION-TODO.md item 3), so it is turned off here;
// card-locator-sleeve*.test.ts cover the rule itself.
process.env.TENCHECK_SLEEVE_BAND = "0";

const CARD_MM = { w: 63.5, h: 88.9 };
const CARD_H = 1760;
const CARD_W = Math.round((CARD_H * CARD_MM.w) / CARD_MM.h);
const MARGIN = 80;
const LARGE = { width: CARD_W + MARGIN * 2, height: CARD_H + MARGIN * 2, margin: MARGIN };

function realCardPng(face: "front" | "back" = "front") {
  return syntheticCardPng({ ...LARGE, face, left: 55, right: 45, top: 52, bottom: 48 });
}

let handles: DbHandles | null = null;
let tmp = "";

function setup() {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tencheck-"));
  handles = openDb(path.join(tmp, "t.sqlite"));
  return handles;
}

afterEach(() => {
  handles?.sqlite.close();
  handles = null;
  if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
});

describe("scan API integration", () => {
  it("grades a front+back scan, stores cost, and writes required events", async () => {
    const db = setup();
    const front = realCardPng();
    const back = realCardPng("back");
    const result = await createScan(db, {
      deviceId: "device-a",
      cardId: "griffey-1989-ud",
      front,
      back,
    });

    expect(result.grade.low!).toBeLessThanOrEqual(result.grade.high!);
    expect(result.grade.confidence).toBeLessThan(1);
    expect(result.estimate.schema_version).toBe("tencheck-grade-v0");
    expect(result.estimate.subgrades?.centering.evidence.length).toBeGreaterThan(0);
    expect(result.model_version).toBe(STUB_MODEL_VERSION);
    expect(result.sample_grade).toBe(true);
    expect(result.cost_usd).toBe(0);
    expect(result.verdict.shipping.label).toMatch(/estimate, not verified/i);
    expect(result.card.label).toMatch(/Sample prices/i);
    expect(result.disclaimer).toBe(
      "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    );
    expect(result.validation).toBe("unvalidated");
    expect(result.official_graded_sample_count).toBeLessThan(30);

    const events = await listEvents(db.db, 50);
    const names = events.map((e) => e.event_name);
    expect(names).toContain("scan_started");
    expect(names).toContain("scan_completed");
    expect(names).toContain("verdict_shown");
    expect(names).toContain("share_card_created");

    const completed = events.find((e) => e.event_name === "scan_completed")!;
    expect(completed.user_id).toBe(result.user_id);
    expect(completed.scan_id).toBe(result.id);
    expect(completed.props).toMatchObject({
      model_version: STUB_MODEL_VERSION,
      cost_usd: 0,
      grade_low: result.grade.low,
      grade_high: result.grade.high,
      confidence: result.grade.confidence,
      reshoot_required: result.estimate.reshoot_required,
    });
  });

  it("does not label an unknown card as Charizard or attach catalog prices", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-unknown",
      front: realCardPng(),
      back: realCardPng("back"),
    });
    expect(result.card.cardName).toBe(UNIDENTIFIED_CARD_NAME);
    expect(result.card.cardName).not.toMatch(/Charizard/i);
    expect(result.card.cardId).toBe("");
    expect(result.card.raw).toBe(0);
    expect(result.card.grade9).toBe(0);
    expect(result.card.grade10).toBe(0);
    expect(result.verdict.valueAtLowUsd).toBeNull();
    expect(result.verdict.valueAtHighUsd).toBeNull();
    expect(result.verdict.expectedNetUsd).toBeNull();
    expect(result.sample_prices_label).toMatch(/No sample prices/i);
  });

  it("still uses a known card id when the client supplies one", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-known",
      cardId: "gengar-fossil-holo",
      front: realCardPng(),
      back: realCardPng("back"),
    });
    expect(result.card.cardId).toBe("gengar-fossil-holo");
    expect(result.card.cardName).toBe("Gengar Holo");
    expect(result.card.raw).toBeGreaterThan(0);
  });

  it("never predicts a 10 without a back photo", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-back",
      cardId: "charizard-base-holo",
      front: realCardPng(),
      back: null,
    });
    expect(result.estimate.reshoot_required).toBe(true);
    expect(result.grade.low).toBeNull();
    expect(result.grade.high).toBeNull();
    if (result.estimate.grade_range) {
      expect(result.estimate.grade_range.high).toBeLessThanOrEqual(8);
      expect(result.estimate.grade_range.low).toBeLessThan(10);
    }
    expect(result.photo_quality).toContain("missing_back");
    expect(result.estimate.photo_quality.missing_back).toBe(true);
    expect(result.estimate.reshoot_required).toBe(true);
    expect(result.verdict.kind).toBe("reshoot");
    expect(result.verdict.valueAtLowUsd).toBeNull();
    expect(result.verdict.expectedNetUsd).toBeNull();
  });

  it("blocks the 4th free scan and unlocks after a mock purchase", async () => {
    const db = setup();
    const front = tinyPng(48, 68, 140);
    const back = tinyPng(48, 68, 100);
    for (let i = 0; i < 3; i++) {
      await createScan(db, {
        deviceId: "device-wall",
        cardId: "gengar-fossil-holo",
        front,
        back,
      });
    }
    await expect(
      createScan(db, {
        deviceId: "device-wall",
        cardId: "gengar-fossil-holo",
        front,
        back,
      }),
    ).rejects.toBeInstanceOf(PaywallError);

    const purchased = await purchasePlan(db, { deviceId: "device-wall", plan: "monthly" });
    expect(purchased.receipt.provider).toBe("mock");
    expect(purchased.receipt.mock).toBe(true);
    expect(purchased.entitlement.canScan).toBe(true);

    const fourth = await createScan(db, {
      deviceId: "device-wall",
      cardId: "gengar-fossil-holo",
      front,
      back,
    });
    expect(fourth.id).toBeTruthy();

    const events = await listEvents(db.db, 200);
    const buy = events.find((e) => e.event_name === "sandbox_purchase_completed");
    expect(buy?.props).toMatchObject({ plan: "monthly", mock: true });
  });

  it("defaults grader to PSA when the request omits it", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-psa",
      cardId: "griffey-1989-ud",
      front: realCardPng(),
      back: realCardPng("back"),
    });
    expect(result.grader).toBe("PSA");
    expect(result.verdict.grader).toBe("PSA");
    expect(result.verdict.headline).toMatch(/PSA fee/);
    expect(result.grader_defaulted).toBe(true);
    expect(result.grader_source).toBe("legacy_default_psa");
    expect(result.grade_labels.low).toMatch(/^PSA /);
    expect(result.disclaimer).toBe(
      "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    );
    const me = await getMe(db, "device-psa");
    expect(me.default_grader).toBe("PSA");
  });

  it("accepts grader=CGC and returns CGC labels, values, and verdict", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-cgc",
      cardId: "griffey-1989-ud",
      front: realCardPng(),
      back: realCardPng("back"),
      grader: "CGC",
    });
    expect(result.grader).toBe("CGC");
    expect(result.grader_defaulted).toBe(false);
    expect(result.grader_source).toBe("request");
    expect(result.grader_label).toBe("CGC rules");
    expect(result.verdict.grader).toBe("CGC");
    expect(result.verdict.headline).toMatch(/CGC fee/);
    expect(result.verdict.headline).not.toMatch(/PSA fee/);
    expect(result.grade_labels.low).toMatch(/^CGC /);
    expect(result.disclaimer).toBe(
      "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.",
    );
    expect(result.validation).toBe("unvalidated");
    expect(result.card.cgc9).toBeGreaterThan(0);
    expect(result.card.grade9).toBe(result.card.psa9);
  });

  it("uses the saved user default when the request omits grader", async () => {
    const db = setup();
    await setDefaultGrader(db, "device-pref", "SGC");
    const me = await getMe(db, "device-pref");
    expect(me.default_grader).toBe("SGC");
    const result = await createScan(db, {
      deviceId: "device-pref",
      cardId: "gengar-fossil-holo",
      front: realCardPng(),
      back: realCardPng("back"),
    });
    expect(result.grader).toBe("SGC");
    expect(result.grader_defaulted).toBe(true);
    expect(result.grader_source).toBe("user_default");
    expect(result.grader_label).toBe("SGC rules (default)");
    expect(result.verdict.grader).toBe("SGC");
    expect(Object.keys(result.estimate.company_predictions ?? {})).toEqual(["SGC"]);
    expect(result.company_predictions?.PSA).toBeUndefined();
    expect(result.company_predictions?.CGC).toBeUndefined();
    const events = await listEvents(db.db, 50);
    const started = events.find((e) => e.event_name === "scan_started");
    expect(started?.props).toMatchObject({
      grader: "SGC",
      grader_defaulted: true,
      grader_source: "user_default",
    });
  });

  it("falls back to PSA with legacy_default_psa when no default is saved", async () => {
    const db = setup();
    const result = await createScan(db, {
      deviceId: "device-legacy-default",
      cardId: "gengar-fossil-holo",
      front: realCardPng(),
      back: realCardPng("back"),
    });
    expect(result.grader).toBe("PSA");
    expect(result.grader_defaulted).toBe(true);
    expect(result.grader_source).toBe("legacy_default_psa");
    expect(result.grader_label).toBe("PSA rules (default)");
  });

  it("rejects an empty-string grader from a new client without consuming a free scan", async () => {
    const db = setup();
    await expect(
      createScan(db, {
        deviceId: "device-empty-grader",
        cardId: "gengar-fossil-holo",
        front: realCardPng(),
        back: realCardPng("back"),
        grader: "",
        graderKeyPresent: true,
        appVersion: "13",
      }),
    ).rejects.toMatchObject({ name: "InvalidGraderError", code: "bad_request" });
    const me = await getMe(db, "device-empty-grader");
    expect(me.entitlement.scansUsed).toBe(0);
  });

  it("treats an empty-string grader from TestFlight build 12 as a missing key", async () => {
    const db = setup();
    await setDefaultGrader(db, "device-tf12", "CGC");
    const result = await createScan(db, {
      deviceId: "device-tf12",
      cardId: "gengar-fossil-holo",
      front: realCardPng(),
      back: realCardPng("back"),
      grader: "",
      graderKeyPresent: true,
      appVersion: "12",
    });
    expect(result.grader).toBe("CGC");
    expect(result.grader_defaulted).toBe(true);
    expect(result.grader_source).toBe("user_default");
  });

  it("returns exactly one company prediction for each requested grader", async () => {
    const db = setup();
    for (const grader of ["PSA", "CGC", "SGC"] as const) {
      const result = await createScan(db, {
        deviceId: `device-${grader.toLowerCase()}-one`,
        cardId: "griffey-1989-ud",
        front: realCardPng(),
        back: realCardPng("back"),
        grader,
      });
      expect(result.grader).toBe(grader);
      expect(result.grader_defaulted).toBe(false);
      const pred = result.estimate.company_predictions?.[grader];
      expect(pred?.engine_status).toBe("stub");
      expect(pred?.engine_status).not.toBe("graded");
      expect(result.grade.preview).toBe(true);
      expect(Object.keys(result.estimate.company_predictions ?? {})).toEqual([grader]);
      expect(Object.keys(result.company_predictions ?? {})).toEqual([grader]);
      expect(result.verdict.grader).toBe(grader);
    }
  });

  it("rejects an invalid grader with 400 semantics and does not consume a free scan", async () => {
    const db = setup();
    await expect(
      createScan(db, {
        deviceId: "device-bad-grader",
        cardId: "gengar-fossil-holo",
        front: realCardPng(),
        back: realCardPng("back"),
        grader: "BGS",
      }),
    ).rejects.toMatchObject({
      name: "InvalidGraderError",
      code: "bad_request",
      message: INVALID_GRADER_MESSAGE,
    });
    const me = await getMe(db, "device-bad-grader");
    expect(me.entitlement.scansUsed).toBe(0);
    expect(me.entitlement.scansRemaining).toBe(3);
    expect(me.entitlement.canScan).toBe(true);
    const events = await listEvents(db.db, 50);
    expect(events.map((e) => e.event_name)).not.toContain("scan_completed");
    expect(events.map((e) => e.event_name)).not.toContain("scan_started");
  });

  it("startScanJob uses the saved default when grader is omitted", async () => {
    const db = setup();
    await setDefaultGrader(db, "device-start-pref", "CGC");
    const started = await startScanJob(db, { deviceId: "device-start-pref" });
    expect(started.grader).toBe("CGC");
    expect(started.grader_defaulted).toBe(true);
    expect(started.grader_source).toBe("user_default");
  });

  it("rejects an invalid grader on scan start before any scan is recorded", async () => {
    const db = setup();
    await expect(startScanJob(db, { deviceId: "device-start-bad", grader: "BGS" })).rejects.toBeInstanceOf(
      InvalidGraderError,
    );
    const me = await getMe(db, "device-start-bad");
    expect(me.entitlement.scansUsed).toBe(0);
    const events = await listEvents(db.db, 50);
    expect(events.map((e) => e.event_name)).not.toContain("scan_started");
  });

  it("reads an old scan stored with three company_predictions and returns only the stored grader", async () => {
    const db = setup();
    const created = await createScan(db, {
      deviceId: "device-legacy",
      cardId: "griffey-1989-ud",
      front: realCardPng(),
      back: realCardPng("back"),
      grader: "PSA",
    });
    const extra = created.estimate.company_predictions?.PSA;
    expect(extra).toBeTruthy();
    const estimate = {
      ...created.estimate,
      company_predictions: {
        PSA: extra!,
        CGC: { ...extra!, grader: "CGC" as const },
        SGC: { ...extra!, grader: "SGC" as const },
      },
    };
    const { eq } = await import("drizzle-orm");
    const { scans } = await import("./schema");
    await db.db
      .update(scans)
      .set({ estimateJson: JSON.stringify(estimate) })
      .where(eq(scans.id, created.id));
    const fetched = await getScan(db, created.id, "device-legacy");
    expect(fetched.grader).toBe("PSA");
    expect(Object.keys(fetched.estimate.company_predictions ?? {})).toEqual(["PSA"]);
    expect(Object.keys(fetched.company_predictions ?? {})).toEqual(["PSA"]);
    expect(fetched.grade.low).toBe(created.grade.low);
  });

  it("does not count primary+fallback Gemini timeouts toward the 3 free scans", async () => {
    const db = setup();
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      model: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
      clock: { now: () => Date.now(), sleep: async () => {} },
      transport: async () => ({ ok: false, timedOut: true, json: null, elapsedMs: 18_000 }),
    });
    await expect(
      createScan(
        db,
        {
          deviceId: "device-timeout",
          cardId: "gengar-fossil-holo",
          front: realCardPng(),
          back: realCardPng("back"),
        },
        provider,
      ),
    ).rejects.toMatchObject({
      name: "GradingBusyError",
      code: "grading_busy",
      status: 503,
      timedOut: true,
      message: FRIENDLY_GRADING_BUSY,
    });
    const me = await getMe(db, "device-timeout");
    expect(me.entitlement.scansUsed).toBe(0);
    expect(me.entitlement.scansRemaining).toBe(3);
    expect(me.entitlement.canScan).toBe(true);
    const events = await listEvents(db.db, 50);
    expect(events.map((e) => e.event_name)).not.toContain("scan_completed");
  });

  it("puts scan_id on the scans log even when Gemini returns grading_busy", async () => {
    const db = setup();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const provider = new HybridGradingProvider({
      apiKey: "test-key",
      model: DEFAULT_GEMINI_MODEL,
      fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
      clock: { now: () => Date.now(), sleep: async () => {} },
      transport: async () => ({
        ok: false,
        status: 503,
        json: { error: { code: 503, message: "high demand", status: "UNAVAILABLE" } },
      }),
    });
    try {
      await withScanLogContext(async () => {
        await expect(
          createScan(
            db,
            {
              deviceId: "device-log-scan-id",
              cardId: "gengar-fossil-holo",
              front: realCardPng(),
              back: realCardPng("back"),
              scanId: "scan-id-from-start-job",
            },
            provider,
          ),
        ).rejects.toMatchObject({ name: "GradingBusyError", code: "grading_busy" });
        logScanRequest(new Request("http://localhost/api/scans"), 503, Date.now());
      });
      const logged = JSON.parse(String(info.mock.calls.at(-1)?.[0])) as {
        scan_id?: string;
        primary_upstream_status?: { status?: number; error?: string };
      };
      expect(logged.scan_id).toBe("scan-id-from-start-job");
      expect(logged.primary_upstream_status).toEqual({ status: 503, error: "UNAVAILABLE" });
    } finally {
      info.mockRestore();
    }
  });

  it("does not count fallback 400/404/500 failures toward the 3 free scans", async () => {
    const db = setup();
    for (const status of [400, 404, 500]) {
      const provider = new HybridGradingProvider({
        apiKey: "test-key",
        model: DEFAULT_GEMINI_MODEL,
        fallbackModel: DEFAULT_GEMINI_FALLBACK_MODEL,
        clock: { now: () => Date.now(), sleep: async () => {} },
        transport: async (_body, model) => {
          if (model === DEFAULT_GEMINI_MODEL) {
            return {
              ok: false,
              status: 429,
              json: { error: { status: "RESOURCE_EXHAUSTED", message: "quota" } },
            };
          }
          return {
            ok: false,
            status,
            json: { error: { code: status, message: "upstream", status: "INTERNAL" } },
          };
        },
      });
      await expect(
        createScan(
          db,
          {
            deviceId: "device-fallback-http",
            cardId: "gengar-fossil-holo",
            front: realCardPng(),
            back: realCardPng("back"),
          },
          provider,
        ),
      ).rejects.toMatchObject({
        name: "GradingUnavailableError",
        status,
        message: FRIENDLY_GRADING_UNAVAILABLE,
      });
      const me = await getMe(db, "device-fallback-http");
      expect(me.entitlement.scansUsed).toBe(0);
      expect(me.entitlement.scansRemaining).toBe(3);
      expect(me.entitlement.canScan).toBe(true);
    }
    const events = await listEvents(db.db, 50);
    expect(events.map((e) => e.event_name)).not.toContain("scan_completed");
  });

  it("does not write photos or scan_started when grading is unavailable", async () => {
    const db = setup();
    const env = process.env as Record<string, string | undefined>;
    const prev = {
      key: process.env.GEMINI_API_KEY,
      node: process.env.NODE_ENV,
      vercel: process.env.VERCEL_ENV,
      demo: process.env.TENCHECK_DEMO_STUB,
      prov: process.env.GRADING_PROVIDER,
    };
    delete process.env.GEMINI_API_KEY;
    delete process.env.GRADING_PROVIDER;
    delete process.env.TENCHECK_DEMO_STUB;
    delete process.env.VERCEL_ENV;
    env.NODE_ENV = "production";
    try {
      await expect(
        createScan(db, {
          deviceId: "device-503",
          cardId: "griffey-1989-ud",
          front: realCardPng(),
          back: realCardPng("back"),
        }),
      ).rejects.toBeInstanceOf(GradingUnavailableError);
      const events = await listEvents(db.db, 50);
      expect(events.map((e) => e.event_name)).not.toContain("scan_started");
      expect(fs.readdirSync(db.uploadDir)).toEqual([]);
    } finally {
      if (prev.key) process.env.GEMINI_API_KEY = prev.key;
      else delete process.env.GEMINI_API_KEY;
      if (prev.node === undefined) delete env.NODE_ENV;
      else env.NODE_ENV = prev.node;
      if (prev.vercel) process.env.VERCEL_ENV = prev.vercel;
      else delete process.env.VERCEL_ENV;
      if (prev.demo) process.env.TENCHECK_DEMO_STUB = prev.demo;
      else delete process.env.TENCHECK_DEMO_STUB;
      if (prev.prov) process.env.GRADING_PROVIDER = prev.prov;
      else delete process.env.GRADING_PROVIDER;
    }
  });
});

describe("scan lookup across storage instances", () => {
  const opened: { db: DbHandles; dir: string }[] = [];

  function openInstance(scanStore?: ScanStore) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tencheck-"));
    const db = openDb(path.join(dir, "t.sqlite"), scanStore ? { scanStore } : undefined);
    opened.push({ db, dir });
    return db;
  }

  afterEach(() => {
    for (const item of opened) {
      item.db.sqlite.close();
      fs.rmSync(item.dir, { recursive: true, force: true });
    }
    opened.length = 0;
  });

  it("returns Scan not found from a fresh sqlite instance (the Vercel 404)", async () => {
    const writer = openInstance();
    const reader = openInstance();
    const created = await createScan(writer, {
      deviceId: "device-isolate",
      cardId: "gengar-fossil-holo",
      front: tinyPng(48, 68, 140),
      back: tinyPng(48, 68, 100),
    });
    await expect(getScan(writer, created.id, "device-isolate")).resolves.toMatchObject({ id: created.id });
    await expect(getScan(reader, created.id, "device-isolate")).rejects.toBeInstanceOf(NotFoundError);
    await expect(getScan(reader, created.id, "device-isolate")).rejects.toThrow("Scan not found");
  });

  it("finds a scan on a fresh sqlite instance when they share a replica store", async () => {
    const replica = createMemoryScanStore();
    const writer = openInstance(replica);
    const reader = openInstance(replica);
    const created = await createScan(writer, {
      deviceId: "device-shared",
      cardId: "gengar-fossil-holo",
      front: tinyPng(48, 68, 140),
      back: tinyPng(48, 68, 100),
    });
    const fetched = await getScan(reader, created.id, "device-shared");
    expect(fetched.id).toBe(created.id);
    expect(fetched.grade).toEqual(created.grade);
    expect(fetched.estimate.schema_version).toBe(created.estimate.schema_version);
    expect(fetched.model_version).toBe(created.model_version);
  });

  it("still 404s on a replica hit when the device id does not match", async () => {
    const replica = createMemoryScanStore();
    const writer = openInstance(replica);
    const reader = openInstance(replica);
    const created = await createScan(writer, {
      deviceId: "device-owner",
      cardId: "gengar-fossil-holo",
      front: tinyPng(48, 68, 140),
      back: tinyPng(48, 68, 100),
    });
    await expect(getScan(reader, created.id, "device-other")).rejects.toBeInstanceOf(NotFoundError);
  });
});
