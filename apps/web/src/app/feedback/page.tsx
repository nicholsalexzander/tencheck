"use client";

import { APP_VERSION, FEEDBACK_CATEGORIES } from "@tencheck/shared";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { deviceHeaders } from "@/lib/device-id";

const LABELS: Record<(typeof FEEDBACK_CATEGORIES)[number], string> = {
  bug: "Bug",
  idea: "Idea",
  grading_wrong: "Grading wrong",
  other: "Other",
};

function FeedbackForm() {
  const params = useSearchParams();
  const attachedScan = params.get("scan_id") ?? "";
  const [message, setMessage] = useState("");
  const [category, setCategory] = useState<string>("");
  const [scanId, setScanId] = useState(attachedScan);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setStatus(null);
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { ...deviceHeaders(), "content-type": "application/json" },
      body: JSON.stringify({
        message,
        category: category || null,
        scan_id: scanId || null,
        app_version: APP_VERSION,
        platform: "web",
      }),
    });
    const json = (await res.json()) as { error?: string; id?: string };
    setBusy(false);
    if (!res.ok) {
      setStatus(json.error ?? "Could not send feedback");
      return;
    }
    setMessage("");
    setStatus("Saved in our database. No email is collected.");
  }

  return (
    <main className="hero">
      <p className="kicker">Feedback</p>
      <h1>Tell us what broke or what to build.</h1>
      <p className="lede">
        This writes to TenCheck&apos;s own <code>feedback</code> table. No email address. No outside
        support tool.
      </p>
      <article className="card" style={{ maxWidth: 640 }}>
        <label className="tiny">Message</label>
        <textarea
          className="file"
          rows={6}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="What happened?"
        />
        <label className="tiny" style={{ display: "block", marginTop: 14 }}>
          Category (optional)
        </label>
        <select className="file" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Skip</option>
          {FEEDBACK_CATEGORIES.map((id) => (
            <option key={id} value={id}>
              {LABELS[id]}
            </option>
          ))}
        </select>
        <label className="tiny" style={{ display: "block", marginTop: 14 }}>
          Attach a scan id (optional)
        </label>
        <input className="file" value={scanId} onChange={(e) => setScanId(e.target.value)} />
        <p className="tiny" style={{ marginTop: 12 }}>
          App version {APP_VERSION} · platform web
        </p>
        <div className="row">
          <button className="btn" disabled={busy || !message.trim()} onClick={() => void submit()}>
            {busy ? "Sending…" : "Submit feedback"}
          </button>
        </div>
        {status ? <p className="banner">{status}</p> : null}
      </article>
    </main>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense fallback={<main className="hero"><p className="muted">Loading…</p></main>}>
      <FeedbackForm />
    </Suspense>
  );
}
