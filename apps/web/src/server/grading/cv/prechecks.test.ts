import { beforeAll, describe, expect, it } from "vitest";
import {
  PLACEHOLDER_CV_PRECHECKS,
  cvPrecheckReasons,
  cvPrechecks,
  type CvPrecheckMeasurements,
  type CvPrechecks,
} from "@tencheck/shared";
import { inspectCardImage, visionCvPrecheckReasons, visionShapeFailed } from "./card-vision";
import { MUST_NOT_REJECT_VARIANTS, physicalCardPng, type SyntheticCardVariant } from "./synthetic";

function cloneChecks(base: CvPrechecks = PLACEHOLDER_CV_PRECHECKS): CvPrechecks {
  return JSON.parse(JSON.stringify(base)) as CvPrechecks;
}

/** Midpoint between real-card and reject populations — test wiring only, not published thresholds. */
function wiringCvPrechecks(
  real: CvPrecheckMeasurements[],
  rejects: Record<"not_card_like" | "screen_detected" | "holder_detected", CvPrecheckMeasurements>,
): CvPrechecks {
  const cfg = cloneChecks();
  cfg.placeholder = true;
  const minLike = Math.min(...real.map((m) => m.card_like_score));
  const maxScreen = Math.max(...real.map((m) => m.screen_score));
  const maxHolder = Math.max(...real.map((m) => m.holder_score));
  cfg.checks.not_card_like.threshold = (minLike + rejects.not_card_like.card_like_score) / 2;
  cfg.checks.screen_detected.threshold = (maxScreen + rejects.screen_detected.screen_score) / 2;
  cfg.checks.holder_detected.threshold = (maxHolder + rejects.holder_detected.holder_score) / 2;
  return cfg;
}

function measure(variant: SyntheticCardVariant, face: "front" | "back" = "front") {
  const png = physicalCardPng({ variant, face });
  const result = inspectCardImage(png, face);
  expect(result.ok, `${variant} ${face} should pass shape`).toBe(true);
  if (!result.ok) throw new Error(`${variant} failed inspect`);
  expect(visionShapeFailed(result), `${variant} ${face} shape reasons`).toBe(false);
  return { png, result, metrics: result.cvPrecheck };
}

describe("CV pre-check measurements", () => {
  let real: Record<(typeof MUST_NOT_REJECT_VARIANTS)[number], ReturnType<typeof measure>>;
  let realMetrics: CvPrecheckMeasurements[];
  let rejects: Record<"not_card_like" | "screen_detected" | "holder_detected", ReturnType<typeof measure>>;

  beforeAll(() => {
    real = Object.fromEntries(MUST_NOT_REJECT_VARIANTS.map((v) => [v, measure(v)])) as typeof real;
    realMetrics = MUST_NOT_REJECT_VARIANTS.map((v) => real[v].metrics);
    rejects = {
      not_card_like: measure("reject_not_card_like"),
      screen_detected: measure("reject_screen"),
      holder_detected: measure("reject_holder"),
    };
  }, 60_000);

  it("placeholder cv_prechecks never reject a must_not_reject fixture", () => {
    const cfg = cvPrechecks();
    expect(cfg.placeholder).toBe(true);
    const failed: string[] = [];
    for (const name of MUST_NOT_REJECT_VARIANTS) {
      const reasons = cvPrecheckReasons(real[name].metrics, cfg);
      if (reasons.length) failed.push(`${name}:${reasons.join(",")}`);
    }
    expect(failed, `false rejects under placeholder: ${failed.join("; ")}`).toEqual([]);
  });

  it("reports a 0 false-reject rate over the must_not_reject list under placeholder thresholds", () => {
    const cfg = cvPrechecks();
    const n = MUST_NOT_REJECT_VARIANTS.length;
    const rejectsCount = MUST_NOT_REJECT_VARIANTS.filter(
      (name) => cvPrecheckReasons(real[name].metrics, cfg).length > 0,
    ).length;
    const rate = rejectsCount / n;
    console.info(`cv_prechecks placeholder false-reject rate ${rejectsCount}/${n} = ${rate}`);
    expect(rate).toBe(0);
  });

  it("scores a blank rectangle lower on card_like than every printed real-card fixture", () => {
    const blank = rejects.not_card_like.metrics.card_like_score;
    for (const name of MUST_NOT_REJECT_VARIANTS) {
      expect(real[name].metrics.card_like_score, name).toBeGreaterThan(blank);
    }
  });

  it("scores an RGB-stripe screen higher than every real-card fixture, including holo/foil", () => {
    const screen = rejects.screen_detected.metrics.screen_score;
    for (const name of MUST_NOT_REJECT_VARIANTS) {
      expect(screen, `${name} screen_score ${real[name].metrics.screen_score}`).toBeGreaterThan(
        real[name].metrics.screen_score,
      );
    }
    expect(rejects.screen_detected.metrics.screen_score).toBe(
      rejects.screen_detected.metrics.subpixel_stripe_score,
    );
  });

  it("scores a nested specular holder higher than glare and dark-border cards", () => {
    const holder = rejects.holder_detected.metrics.holder_score;
    expect(holder).toBeGreaterThan(real.glare.metrics.holder_score);
    expect(holder).toBeGreaterThan(real.dark_border.metrics.holder_score);
    expect(holder).toBeGreaterThan(real.holo_foil.metrics.holder_score);
    expect(rejects.holder_detected.metrics.specular_ring_score).toBeGreaterThan(0);
    console.info(
      "cv_precheck scores",
      JSON.stringify({
        rejects: {
          not_card_like: rejects.not_card_like.metrics.card_like_score,
          screen: rejects.screen_detected.metrics.screen_score,
          holder: rejects.holder_detected.metrics.holder_score,
        },
        real: Object.fromEntries(
          MUST_NOT_REJECT_VARIANTS.map((name) => [
            name,
            {
              card_like: real[name].metrics.card_like_score,
              screen: real[name].metrics.screen_score,
              holder: real[name].metrics.holder_score,
            },
          ]),
        ),
      }),
    );
  });

  it("does not require a printed border: borderless/full-art stays card-like", () => {
    expect(real.borderless_full_art.metrics.card_like_score).toBeGreaterThan(
      rejects.not_card_like.metrics.card_like_score,
    );
    expect(real.borderless_full_art.metrics.print_energy).toBeGreaterThan(
      rejects.not_card_like.metrics.print_energy,
    );
  });

  it("true-rejects each check when wiring thresholds sit in the fixture gap", () => {
    const fire = wiringCvPrechecks(realMetrics, {
      not_card_like: rejects.not_card_like.metrics,
      screen_detected: rejects.screen_detected.metrics,
      holder_detected: rejects.holder_detected.metrics,
    });
    expect(cvPrecheckReasons(rejects.not_card_like.metrics, fire)).toContain("not_card_like");
    expect(cvPrecheckReasons(rejects.screen_detected.metrics, fire)).toContain("screen_detected");
    expect(cvPrecheckReasons(rejects.holder_detected.metrics, fire)).toContain("holder_detected");
    for (const name of MUST_NOT_REJECT_VARIANTS) {
      expect(cvPrecheckReasons(real[name].metrics, fire), name).toEqual([]);
    }
    expect(visionCvPrecheckReasons(rejects.screen_detected.result, null, fire)).toContain("screen_detected");
  });
});
