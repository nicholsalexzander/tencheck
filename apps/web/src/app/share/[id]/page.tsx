import { DISCLAIMER, SAMPLE_PRICES_LABEL } from "@tencheck/shared";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { scans } from "@/server/schema";

export default async function SharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rows = await getDb().db.select().from(scans).where(eq(scans.id, id)).limit(1);
  const row = rows[0];
  if (!row) notFound();
  const estimate = JSON.parse(row.estimateJson) as {
    grade_range?: { low: number; high: number };
    confidence: number;
    reshoot_required?: boolean;
  };
  const verdict = JSON.parse(row.verdictJson) as { label: string };
  const range =
    estimate.grade_range == null
      ? estimate.reshoot_required
        ? "Retake — no grade"
        : "Cannot grade"
      : `${estimate.grade_range.low}–${estimate.grade_range.high}`;

  return (
    <main className="hero">
      <p className="kicker">Share card</p>
      <h1>{range}</h1>
      <p className="muted">{Math.round(estimate.confidence * 100)}% confidence · {verdict.label}</p>
      <p className="banner">{SAMPLE_PRICES_LABEL}</p>
      <p className="tiny">{DISCLAIMER}</p>
      <img className="share-img" src={`/api/share/${id}/image`} alt="TenCheck share card" />
      <div className="row">
        <Link className="btn" href={`/scan/${id}`}>Back to result</Link>
      </div>
    </main>
  );
}
