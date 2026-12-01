"use client";

import { useEffect, useState } from "react";

type Row = {
  event_name: string;
  user_id: string;
  scan_id: string | null;
  ts: string;
  props: Record<string, unknown>;
};

export default function EventsPage() {
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/events?limit=200");
      const json = (await res.json()) as { events: Row[] };
      setRows(json.events ?? []);
    })();
  }, []);

  return (
    <main className="hero">
      <p className="kicker">Dogfood</p>
      <h1>Events table</h1>
      <p className="lede">
        First-party log: <code>events(event_name, user_id, scan_id, ts, props)</code>. Also{" "}
        <code>GET /api/events</code> or <code>pnpm --filter @tencheck/web events</code>.
      </p>
      <div className="card" style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--muted)" }}>
              <th>event_name</th>
              <th>user_id</th>
              <th>scan_id</th>
              <th>ts</th>
              <th>props</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.ts}-${i}`} style={{ borderTop: "1px solid var(--line)" }}>
                <td>{row.event_name}</td>
                <td>{row.user_id.slice(0, 8)}</td>
                <td>{row.scan_id ? row.scan_id.slice(0, 8) : ""}</td>
                <td>{row.ts}</td>
                <td><code>{JSON.stringify(row.props)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="muted">no data yet</p> : null}
      </div>
    </main>
  );
}
