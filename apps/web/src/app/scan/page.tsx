"use client";

import {
  CAPTURE_TIPS,
  GRADER_IDS,
  SAMPLE_CARDS,
  SAMPLE_PRICES_LABEL,
  mapScanFailure,
  type GraderId,
} from "@tencheck/shared";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { deviceHeaders } from "@/lib/device-id";

export default function ScanPage() {
  const router = useRouter();
  const [cardId, setCardId] = useState(SAMPLE_CARDS[0]!.id);
  const [grader, setGrader] = useState<GraderId>("PSA");
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const card = useMemo(() => SAMPLE_CARDS.find((c) => c.id === cardId) ?? SAMPLE_CARDS[0]!, [cardId]);

  function onFile(side: "front" | "back", file: File | null) {
    if (side === "front") {
      setFront(file);
      setFrontUrl(file ? URL.createObjectURL(file) : null);
    } else {
      setBack(file);
      setBackUrl(file ? URL.createObjectURL(file) : null);
    }
  }

  async function submit() {
    if (!front) {
      setError("Add a front photo (camera or library).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const start = await fetch("/api/scans", {
        method: "POST",
        headers: { ...deviceHeaders(), "content-type": "application/json" },
        body: JSON.stringify({ action: "start", cardId, grader }),
      });
      const started = (await start.json()) as { scan_id?: string };
      const form = new FormData();
      form.set("cardId", cardId);
      form.set("grader", grader);
      form.set("front", front);
      if (back) form.set("back", back);
      if (started.scan_id) form.set("scanId", started.scan_id);
      const res = await fetch("/api/scans", { method: "POST", headers: deviceHeaders(), body: form });
      const json = (await res.json()) as { id?: string; error?: string; code?: string; message?: string };
      if (res.status === 402) {
        router.push("/paywall");
        return;
      }
      if (!res.ok || !json.id) {
        setError(mapScanFailure({ status: res.status, body: json }).message);
        return;
      }
      router.push(`/scan/${json.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="hero">
      <p className="kicker">Guided capture</p>
      <h1>Front, then back.</h1>
      <p className="lede">Frame the card in the guides. Corners in, camera square, out of the sleeve. Library upload is fine for this web preview.</p>
      <p className="banner">{SAMPLE_PRICES_LABEL}</p>

      <label className="tiny">Score with</label>
      <select
        className="file"
        value={grader}
        onChange={(e) => setGrader(e.target.value as GraderId)}
      >
        {GRADER_IDS.map((id) => (
          <option key={id} value={id}>
            {id}
          </option>
        ))}
      </select>

      <label className="tiny" style={{ marginTop: 16 }}>Sample card</label>
      <select className="file" value={cardId} onChange={(e) => setCardId(e.target.value)}>
        {SAMPLE_CARDS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.year} {c.set} {c.name} ({c.category})
          </option>
        ))}
      </select>
      <p className="tiny" style={{ marginTop: 8 }}>
        {card.name} · raw ${card.raw} · 9 ${card.grade9} · 10 ${card.grade10}
      </p>

      <section className="grid" style={{ marginTop: 28 }}>
        <CaptureSlot
          label="1 · Front"
          url={frontUrl}
          onChange={(file) => onFile("front", file)}
        />
        <CaptureSlot
          label="2 · Back"
          url={backUrl}
          onChange={(file) => onFile("back", file)}
        />
      </section>

      <ul className="muted" style={{ marginTop: 24, paddingLeft: 18, lineHeight: 1.6 }}>
        {CAPTURE_TIPS.map((tip) => (
          <li key={tip.id}>
            <strong style={{ color: "var(--ink)" }}>{tip.title}.</strong> {tip.body}
          </li>
        ))}
      </ul>

      {error ? <p className="banner">{error}</p> : null}
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => void submit()}>
          {busy ? "Grading…" : back ? "Grade front + back" : "Grade front only (will flag missing back)"}
        </button>
      </div>
    </main>
  );
}

function CaptureSlot({
  label,
  url,
  onChange,
}: {
  label: string;
  url: string | null;
  onChange: (file: File | null) => void;
}) {
  return (
    <article className="card">
      <h3>{label}</h3>
      <div className="stage">
        {url ? <img className="preview" src={url} alt="" /> : null}
        <div className="guides" />
      </div>
      <input
        className="file"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
    </article>
  );
}
