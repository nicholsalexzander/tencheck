import Link from "next/link";
import { DISCLAIMER, FREE_SCAN_LIMIT, SAMPLE_PRICES_LABEL } from "@tencheck/shared";

export default function HomePage() {
  return (
    <main className="hero">
      <p className="kicker">AI pre-grader · preview</p>
      <h1>Don’t ship a seven to a ten-dollar hope.</h1>
      <p className="lede">
        Photograph the front and back. TenCheck returns a predicted grade <em>range</em> with
        confidence, sub-scores, sample values, and a submit-or-don’t call after fees. Three free
        scans, then a mock paywall. {DISCLAIMER}
      </p>
      <div className="row">
        <Link className="btn" href="/scan">Scan a card</Link>
        <Link className="btn secondary" href="/paywall">Preview paywall</Link>
        <Link className="btn secondary" href="/settings">Settings</Link>
      </div>
      <p className="banner">{SAMPLE_PRICES_LABEL}. {FREE_SCAN_LIMIT} free scans on this device, then $9.99/month or $79/year — mock checkout only.</p>
      <section className="grid">
        <article className="card">
          <h3>Range, not a slab</h3>
          <p className="muted">Every result is a low–high band plus confidence. Never a single guaranteed number.</p>
        </article>
        <article className="card">
          <h3>Four attributes</h3>
          <p className="muted">Centering, corners, edges, surface — and the weakest one is called out as the limiter.</p>
        </article>
        <article className="card">
          <h3>Fee-aware verdict</h3>
          <p className="muted">Value $39.99 / Standard $59.99 / Priority $79.99, plus a labeled shipping estimate that is not verified.</p>
        </article>
      </section>
    </main>
  );
}
