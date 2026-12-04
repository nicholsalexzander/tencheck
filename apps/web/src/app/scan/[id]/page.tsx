"use client";

import {
  DISCLAIMER,
  GRADE_UNAVAILABLE_LABEL,
  PREVIEW_GRADE_LABEL,
  SAMPLE_PRICES_LABEL,
  displayValuesFor,
  gradingModelLabel,
  hasSamplePrices,
  tryParseGraderId,
  type GraderId,
} from "@tencheck/shared";
import {
  backCenteringDisplayLabel,
  formatCompanyPredictionLine,
  previewGradeVisible,
  visibleCompanyPredictions,
} from "@/lib/scan-result-ui";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { deviceHeaders } from "@/lib/device-id";

type ScanPayload = {
  id: string;
  grade: { low: number | null; high: number | null; confidence: number | null; unavailable?: boolean; preview?: boolean };
  limiting_factor: string;
  photo_quality: string[];
  model_version: string;
  cost_usd: number;
  company_predictions?: Record<
    string,
    {
      grader: string;
      engine_status?: "graded" | "retake" | "cannot_grade" | "stub";
      low?: number;
      high?: number;
      confidence?: number;
      limiting_factors: string[];
    }
  >;
  estimate: {
    reshoot_required: boolean;
    ungradable_risk?: { flagged: boolean };
    subgrades?: Record<string, { score: number; evidence: string }>;
    photo_quality: { capture_guidance?: string[]; summary: string };
    confidence?: number;
    company_predictions?: Record<
      string,
      {
        grader: string;
        engine_status?: "graded" | "retake" | "cannot_grade" | "stub";
        low?: number;
        high?: number;
        confidence?: number;
        limiting_factors: string[];
      }
    >;
  };
  grader?: GraderId;
  grader_defaulted?: boolean;
  grader_source?: string;
  grader_label?: string;
  card: {
    cardId?: string;
    cardName: string;
    set: string;
    year: number;
    raw: number;
    grade9: number;
    grade10: number;
    cgc9?: number;
    cgc10?: number;
    sgc9?: number;
    sgc10?: number;
    label: string;
  };
  verdict: {
    kind: "submit" | "dont_submit" | "borderline" | "reshoot" | "cannot_grade";
    label: string;
    reason: string;
    grader?: GraderId;
    rawUsd: number;
    valueAtLowUsd: number | null;
    valueAtHighUsd: number | null;
    expectedGradedUsd: number | null;
    fee: {
      tier: { name: string; feeUsd: number } | null;
      exceedsPreviewCaps: boolean;
      declaredUsd: number | null;
      feeStatus?: "ok" | "unverified";
    };
    feeStatus?: "ok" | "unverified";
    shipping: { estimateUsd: number; label: string };
    totalCostUsd: number | null;
    netAtLowUsd: number | null;
    netAtHighUsd: number | null;
    expectedNetUsd: number | null;
  };
  share_image_url: string;
  entitlement: { scansUsed: number; scansRemaining: number; paid: boolean; canScan: boolean };
  sample_grade?: boolean;
};

function money(n: number | null | undefined) {
  if (n == null) return "—";
  return n >= 1000 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : `$${n.toFixed(2)}`;
}

export default function ResultPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<ScanPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch(`/api/scans/${params.id}`, { headers: deviceHeaders() });
      if (!res.ok) {
        setError("Could not load this scan.");
        return;
      }
      setData((await res.json()) as ScanPayload);
    })();
  }, [params.id]);

  if (error) return <main className="hero"><p className="banner">{error}</p></main>;
  if (!data) return <main className="hero"><p className="muted">Loading result…</p></main>;

  const cannotGrade =
    data.verdict.kind === "cannot_grade" || data.estimate.ungradable_risk?.flagged === true;
  const grader = tryParseGraderId(data.grader) ?? tryParseGraderId(data.verdict.grader);
  if (!grader) {
    return (
      <main className="hero">
        <p className="banner">Could not load this scan: unknown grader.</p>
      </main>
    );
  }
  const range =
    data.grade.unavailable
      ? GRADE_UNAVAILABLE_LABEL
      : data.grade.low == null || data.grade.high == null
        ? cannotGrade
          ? "Cannot grade"
          : "Retake — no grade"
        : `${data.grade.low}–${data.grade.high}`;
  const withheld = cannotGrade || data.estimate.reshoot_required || data.grade.low == null || data.grade.unavailable;
  const graderLabel = data.grader_label ?? (data.grader_defaulted ? `${grader} rules (default)` : grader);
  const display = displayValuesFor(
    {
      raw: data.card.raw,
      grade9: data.card.grade9,
      grade10: data.card.grade10,
      cgc9: data.card.cgc9 ?? data.card.grade9,
      cgc10: data.card.cgc10 ?? data.card.grade10,
      sgc9: data.card.sgc9 ?? data.card.grade9,
      sgc10: data.card.sgc10 ?? data.card.grade10,
    },
    grader,
  );
  const feeUnverified =
    data.verdict.fee.feeStatus === "unverified" ||
    data.verdict.feeStatus === "unverified" ||
    !data.verdict.fee.tier;
  const feeCopy = `${grader} fees not yet verified`;
  const feeLabel = feeUnverified
    ? feeCopy
    : `${grader} fee (declared up to ${money(data.verdict.fee.declaredUsd)})`;
  const sgcBackNote = backCenteringDisplayLabel(grader);
  const priced = hasSamplePrices(data.card.cardId);
  const modelLabel = gradingModelLabel(data.model_version);

  return (
    <main className="hero">
      {priced ? <p className="kicker">{data.card.year} · {data.card.set}</p> : null}
      <h1>{data.card.cardName}</h1>
      {priced ? <p className="banner">{SAMPLE_PRICES_LABEL}</p> : <p className="banner">{data.card.label}</p>}
      {previewGradeVisible(data.sample_grade, data.model_version) || data.grade.preview ? (
        <p className="banner">{PREVIEW_GRADE_LABEL}</p>
      ) : null}
      <p className="tiny">{DISCLAIMER}</p>
      {sgcBackNote ? <p className="tiny">{sgcBackNote}</p> : null}

      <section className="card" style={{ marginTop: 24 }}>
        <p className="tiny">{graderLabel}</p>
        <p className="tiny">Predicted range</p>
        <div className="range">{range}</div>
        {withheld || data.grade.confidence == null ? null : (
          <p style={{ color: "var(--gold)", marginTop: 8 }}>
            {Math.round(data.grade.confidence * 100)}% confidence that a returned overall grade falls inside this range
          </p>
        )}
        <p className="muted">
          {withheld
            ? data.estimate.photo_quality.summary
            : `Never a single guaranteed number. Limiting factor: ${data.limiting_factor}.`}
        </p>
        {cannotGrade ? (
          <p className="banner">{data.estimate.photo_quality.summary}</p>
        ) : data.estimate.reshoot_required ? (
          <p className="banner">Reshoot required. {data.estimate.photo_quality.summary}</p>
        ) : null}
        {data.photo_quality.length ? (
          <p className="tiny">Photo flags: {data.photo_quality.join(", ")}</p>
        ) : null}
        {(data.company_predictions ?? data.estimate.company_predictions) ? (
          <div className="math" style={{ marginTop: 16 }}>
            {(() => {
              const preds = data.company_predictions ?? data.estimate.company_predictions ?? {};
              const selected = preds[grader];
              const selectedRetake =
                data.estimate.reshoot_required || selected?.engine_status === "retake";
              const shown = visibleCompanyPredictions(preds, grader, selectedRetake);
              return (
                <>
                  {shown.note ? <p className="tiny">{shown.note}</p> : null}
                  {shown.items.map((p) => (
                    <div key={p.grader}>
                      <span>{p.grader}</span>
                      <span>{formatCompanyPredictionLine(p)}</span>
                    </div>
                  ))}
                </>
              );
            })()}
          </div>
        ) : null}
      </section>

      <section className="grid">
        <article className="card">
          <h3>Subgrades</h3>
          <div className="subgrades">
            {data.estimate.subgrades ? (
              Object.entries(data.estimate.subgrades).map(([name, sub]) => (
                <div className="sub" key={name}>
                  <strong style={{ textTransform: "capitalize" }}>{name}</strong>
                  <span>{sub.score}</span>
                  <span className="muted">{sub.evidence}</span>
                </div>
              ))
            ) : (
              <p className="muted">{cannotGrade ? "Cannot grade — no subgrades." : "Retake — no subgrades."}</p>
            )}
          </div>
        </article>
        {priced ? (
        <article className="card">
          <h3>Sample values</h3>
          <div className="math">
            <div><span>Raw</span><span>{money(data.card.raw)}</span></div>
            <div><span>{display.nineLabel}</span><span>{money(display.nine)}</span></div>
            <div><span>{display.tenLabel}</span><span>{money(display.ten)}</span></div>
          </div>
          <p className="tiny" style={{ marginTop: 12 }}>{data.card.label}</p>
        </article>
        ) : null}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <span className={`pill ${data.verdict.kind}`}>{data.verdict.label}</span>
        <p style={{ marginTop: 12 }}>{data.verdict.reason}</p>
        {withheld || !priced ? null : (
        <div className="math" style={{ marginTop: 16 }}>
          <div><span>Value at range low</span><span>{money(data.verdict.valueAtLowUsd)}</span></div>
          <div><span>Value at range high</span><span>{money(data.verdict.valueAtHighUsd)}</span></div>
          <div><span>Expected graded (range × confidence)</span><span>{money(data.verdict.expectedGradedUsd)}</span></div>
          <div>
            <span>{feeLabel}</span>
            <span>{feeUnverified ? "—" : money(data.verdict.fee.tier!.feeUsd)}</span>
          </div>
          <div><span>{data.verdict.shipping.label}</span><span>{money(data.verdict.shipping.estimateUsd)}</span></div>
          <div><strong>Expected net vs raw</strong><strong>{money(data.verdict.expectedNetUsd)}</strong></div>
          <div><span>Net at low / high</span><span>{money(data.verdict.netAtLowUsd)} / {money(data.verdict.netAtHighUsd)}</span></div>
        </div>
        )}
        {data.verdict.fee.exceedsPreviewCaps ? (
          <p className="tiny" style={{ marginTop: 12 }}>Declared value is above this preview's highest listed fee cap. A higher unpublished tier would apply in production.</p>
        ) : null}
      </section>

      {data.estimate.reshoot_required && !cannotGrade ? (
          <div className="row">
          <Link className="btn" href="/scan">Reshoot with guides</Link>
        </div>
      ) : null}

      <section className="grid">
        <article className="card">
          <h3>Share card</h3>
          <p className="tiny">Server-rendered · 9:16</p>
          <img className="share-img" src={data.share_image_url} alt="TenCheck share card" />
          <div className="row">
            <Link className="btn secondary" href={`/share/${data.id}`}>Open share page</Link>
            <button
              className="btn"
              onClick={async () => {
                await fetch(`/api/scans/${data.id}/share`, { method: "POST", headers: deviceHeaders() });
                const abs = `${window.location.origin}${data.share_image_url}`;
                if (navigator.share) {
                  await navigator.share({ title: "TenCheck", url: `${window.location.origin}/share/${data.id}` });
                } else {
                  await navigator.clipboard.writeText(abs);
                  alert("Share link copied.");
                }
              }}
            >
              Share
            </button>
          </div>
        </article>
        <article className="card">
          <h3>This scan</h3>
          <p className="tiny">
            {modelLabel.showLabel
              ? `model ${data.model_version}${modelLabel.note ? ` · ${modelLabel.note}` : ""} · `
              : null}
            cost ${data.cost_usd.toFixed(4)}
          </p>
          <p className="muted">
            Scans used: {data.entitlement.scansUsed}
            {data.entitlement.paid ? " · paid preview entitlement" : ` · ${data.entitlement.scansRemaining === Infinity ? "unlimited" : data.entitlement.scansRemaining} free remaining`}
          </p>
          {!data.entitlement.canScan ? <Link className="btn" href="/paywall">Continue on paywall</Link> : null}
          <div className="row">
            <Link className="btn secondary" href={`/feedback?scan_id=${data.id}`}>
              Send feedback on this scan
            </Link>
          </div>
        </article>
      </section>
    </main>
  );
}
