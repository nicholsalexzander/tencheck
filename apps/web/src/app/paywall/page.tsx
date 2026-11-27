"use client";

import { MOCK_PAYMENTS_LABEL, PLANS } from "@tencheck/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { deviceHeaders } from "@/lib/device-id";

export default function PaywallPage() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    void fetch("/api/me?surface=paywall", { headers: deviceHeaders() });
  }, []);

  async function buy(plan: "monthly" | "annual") {
    setBusy(plan);
    setNote(null);
    const res = await fetch("/api/purchases", {
      method: "POST",
      headers: { ...deviceHeaders(), "content-type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const json = (await res.json()) as { error?: string; receipt?: { mock: boolean; plan: string } };
    setBusy(null);
    if (!res.ok) {
      setNote(json.error ?? "Purchase failed");
      return;
    }
    setNote(`${MOCK_PAYMENTS_LABEL}. Mock ${json.receipt?.plan} receipt stored (provider: mock).`);
    setTimeout(() => router.push("/scan"), 900);
  }

  return (
    <main className="hero">
      <p className="kicker">Paywall</p>
      <h1>Three free scans, then this wall.</h1>
      <p className="banner">{MOCK_PAYMENTS_LABEL}. Adapter seams are ready for RevenueCat (mobile) and Stripe test mode (web).</p>
      <section className="grid">
        <article className="card">
          <h3>Monthly</h3>
          <p className="range" style={{ fontSize: 48 }}>{PLANS.monthly.label}</p>
          <p className="muted">Unlocks scans on this device for the preview month.</p>
          <button className="btn" disabled={!!busy} onClick={() => void buy("monthly")}>
            {busy === "monthly" ? "Recording mock receipt…" : "Mock subscribe"}
          </button>
        </article>
        <article className="card">
          <h3>Annual</h3>
          <p className="range" style={{ fontSize: 48 }}>{PLANS.annual.label}</p>
          <p className="muted">Same unlock path. Receipt still has mock: true.</p>
          <button className="btn secondary" disabled={!!busy} onClick={() => void buy("annual")}>
            {busy === "annual" ? "Recording mock receipt…" : "Mock annual"}
          </button>
        </article>
      </section>
      {note ? <p className="banner" style={{ marginTop: 24 }}>{note}</p> : null}
    </main>
  );
}
