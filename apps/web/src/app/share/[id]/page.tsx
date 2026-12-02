import { DISCLAIMER, PREVIEW_GRADE_LABEL, SAMPLE_PRICES_LABEL, isSampleGrade } from "@tencheck/shared";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { scans } from "@/server/schema";
import { sharePageCopy } from "./copy";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rows = await getDb().db.select().from(scans).where(eq(scans.id, id)).limit(1);
  const row = rows[0];
  if (!row) notFound();
  const estimate = JSON.parse(row.estimateJson) as {
    grade_range?: { low: number; high: number };
    confidence?: number;
    reshoot_required?: boolean;
    ungradable_risk?: { flagged?: boolean };
  };
  const verdict = JSON.parse(row.verdictJson) as { label: string; kind?: string };
  const cannotGrade = verdict.kind === "cannot_grade" || estimate.ungradable_risk?.flagged === true;
  const range =
    estimate.grade_range == null
      ? cannotGrade
        ? "Cannot grade"
        : "Retake — no grade"
      : `${estimate.grade_range.low}–${estimate.grade_range.high}`;
  const confidenceLine =
    estimate.grade_range == null || estimate.confidence == null
      ? cannotGrade
        ? "Cannot grade — no confidence"
        : "Retake — no confidence"
      : `${Math.round(estimate.confidence * 100)}% confidence`;
  const { backCenteringNote } = sharePageCopy(row.grader);

  return (
    <main className="hero">
      <p className="kicker">Share card</p>
      <h1>{range}</h1>
      <p className="muted">{confidenceLine} · {verdict.label}</p>
      <p className="banner">{SAMPLE_PRICES_LABEL}</p>
      {isSampleGrade({ modelVersion: row.modelVersion }) ? (
        <p className="banner">{PREVIEW_GRADE_LABEL}</p>
      ) : null}
      <p className="tiny">{DISCLAIMER}</p>
      {backCenteringNote ? <p className="tiny">{backCenteringNote}</p> : null}
      <img className="share-img" src={`/api/share/${id}/image`} alt="TenCheck share card" />
      <div className="row">
        <Link className="btn" href={`/scan/${id}`}>Back to result</Link>
      </div>
    </main>
  );
}
