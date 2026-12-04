import React from "react";
import {
  DISCLAIMER,
  GRADE_UNAVAILABLE_LABEL,
  SAMPLE_PRICES_LABEL,
  graderRulesLabel,
  gradingModelLabel,
  tryParseGraderId,
  type VerdictMath,
} from "@tencheck/shared";
import { backCenteringDisplayLabel, shareCardPreviewLabel } from "@/lib/scan-result-ui";
import { tinyPng } from "./image-meta";

export type ShareCardInput = {
  cardName: string;
  setLine: string;
  grader: string;
  graderDefaulted?: boolean;
  grade: { low: number | null; high: number | null; confidence: number | null; unavailable?: boolean; preview?: boolean };
  values: { raw: number; grade9: number; grade10: number; nineLabel?: string; tenLabel?: string };
  verdict: Pick<VerdictMath, "kind" | "label" | "expectedNetUsd">;
  sampleGrade?: boolean;
  modelVersion?: string | null;
};

export type ShareCardCopy = {
  range: string;
  confidence: string;
  graderLine: string;
  previewLabel: string | null;
  backCenteringNote: string | null;
  samplePricesLabel: string;
  disclaimer: string;
  verdictLine: string;
  modelLine: string | null;
};

export function shareCardCopy(input: ShareCardInput): ShareCardCopy {
  const graderId = tryParseGraderId(input.grader);
  const graderLine = graderId
    ? graderRulesLabel(graderId, Boolean(input.graderDefaulted))
    : input.grader;
  const range =
    input.grade.unavailable
      ? GRADE_UNAVAILABLE_LABEL
      : input.grade.low == null || input.grade.high == null
        ? input.verdict.kind === "cannot_grade"
          ? "Cannot grade"
          : "Retake — no grade"
        : `${formatGrade(input.grade.low)}–${formatGrade(input.grade.high)}`;
  const confidence =
    input.grade.low == null || input.grade.high == null || input.grade.confidence == null
      ? input.verdict.kind === "cannot_grade"
        ? "Cannot grade — no confidence"
        : "Retake — no confidence"
      : `${Math.round(input.grade.confidence * 100)}% confidence`;
  const net =
    input.verdict.kind !== "reshoot" &&
    input.verdict.kind !== "cannot_grade" &&
    input.verdict.expectedNetUsd != null
      ? ` · expected net ${money(input.verdict.expectedNetUsd)}`
      : "";
  const model = gradingModelLabel(input.modelVersion);
  const modelLine = model.showLabel && model.modelId
    ? model.note
      ? `${model.modelId} · ${model.note}`
      : model.modelId
    : null;
  return {
    range,
    confidence,
    graderLine,
    previewLabel: shareCardPreviewLabel(input.sampleGrade || input.grade.preview),
    backCenteringNote: backCenteringDisplayLabel(input.grader),
    samplePricesLabel: SAMPLE_PRICES_LABEL,
    disclaimer: DISCLAIMER,
    verdictLine: `${input.verdict.label}${net}`,
    modelLine,
  };
}

function money(n: number): string {
  return n >= 1000
    ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
    : `$${n.toFixed(2)}`;
}

export async function renderShareCardPng(input: ShareCardInput): Promise<Buffer> {
  try {
    const { ImageResponse } = await import("next/og");
    const copy = shareCardCopy(input);
    const verdictColor =
      input.verdict.kind === "submit"
        ? "#5ecf9a"
        : input.verdict.kind === "dont_submit" || input.verdict.kind === "cannot_grade"
          ? "#e07060"
          : "#d4b56a";

    const element = (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: "#0c0d10",
          color: "#f3efe4",
          padding: "72px 64px",
          fontFamily: "Georgia, serif",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, letterSpacing: 4, textTransform: "uppercase", color: "#d4b56a" }}>
          <span>TenCheck</span>
          {copy.previewLabel ? (
            <span style={{ fontSize: 18, letterSpacing: 2, maxWidth: 520, textAlign: "right" }}>
              {copy.previewLabel}
            </span>
          ) : (
            <span />
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 80 }}>
          <div style={{ fontSize: 22, color: "#9a9486", letterSpacing: 2, textTransform: "uppercase" }}>{input.setLine}</div>
          <div style={{ fontSize: 64, lineHeight: 1.1, marginTop: 12 }}>{input.cardName}</div>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 64,
            border: "1px solid #2a2d36",
            borderRadius: 24,
            padding: 48,
            background: "#14161c",
          }}
        >
          <div style={{ fontSize: 22, color: "#9a9486", letterSpacing: 2, textTransform: "uppercase" }}>{copy.graderLine}</div>
          <div style={{ fontSize: 22, color: "#9a9486", letterSpacing: 2, textTransform: "uppercase", marginTop: 8 }}>Predicted range</div>
          <div style={{ fontSize: 120, lineHeight: 1, marginTop: 8 }}>{copy.range}</div>
          <div style={{ fontSize: 32, color: "#d4b56a", marginTop: 12 }}>{copy.confidence}</div>
          <div style={{ fontSize: 22, color: "#9a9486", marginTop: 8 }}>Never a single guaranteed number</div>
          {copy.backCenteringNote ? (
            <div style={{ fontSize: 24, color: "#d4b56a", marginTop: 16, lineHeight: 1.3, maxWidth: 880 }}>
              {copy.backCenteringNote}
            </div>
          ) : null}
          {copy.modelLine ? (
            <div style={{ fontSize: 20, color: "#6f6a60", marginTop: 14, letterSpacing: 0.4 }}>
              {copy.modelLine}
            </div>
          ) : null}
        </div>
        {input.values.raw || input.values.grade9 || input.values.grade10 ? (
          <div style={{ display: "flex", marginTop: 40, gap: 24 }}>
            <ValueChip label="Raw" value={money(input.values.raw)} />
            <ValueChip label={input.values.nineLabel ?? "At 9"} value={money(input.values.grade9)} />
            <ValueChip label={input.values.tenLabel ?? "At 10"} value={money(input.values.grade10)} />
          </div>
        ) : null}
        {input.values.raw || input.values.grade9 || input.values.grade10 ? (
          <div style={{ display: "flex", fontSize: 22, color: "#9a9486", marginTop: 16 }}>{copy.samplePricesLabel}</div>
        ) : null}
        <div
          style={{
            display: "flex",
            marginTop: 48,
            borderRadius: 18,
            padding: "28px 36px",
            background: verdictColor,
            color: "#0c0d10",
            fontSize: 42,
            fontWeight: 700,
          }}
        >
          {copy.verdictLine}
        </div>
        <div style={{ display: "flex", marginTop: "auto", fontSize: 22, color: "#9a9486", lineHeight: 1.4 }}>
          {copy.disclaimer}
        </div>
      </div>
    );

    const res = new ImageResponse(element, { width: 1080, height: 1920 });
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return tinyPng(1080, 1920, 18);
  }
}

function formatGrade(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function ValueChip({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        border: "1px solid #2a2d36",
        borderRadius: 16,
        padding: 24,
        background: "#14161c",
      }}
    >
      <div style={{ fontSize: 20, color: "#9a9486", letterSpacing: 2, textTransform: "uppercase" }}>{label}</div>
      <div style={{ fontSize: 36, marginTop: 8 }}>{value}</div>
    </div>
  );
}
