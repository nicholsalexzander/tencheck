import { APP_VERSION, DISCLAIMER } from "@tencheck/shared";
import Link from "next/link";

export default function SettingsPage() {
  return (
    <main className="hero">
      <p className="kicker">Settings</p>
      <h1>Preview controls</h1>
      <section className="grid">
        <article className="card">
          <h3>Feedback</h3>
          <p className="muted">Bugs, features, and billing notes stay in our database. No email inbox.</p>
          <Link className="btn" href="/feedback">Send feedback</Link>
        </article>
        <article className="card">
          <h3>This build</h3>
          <p className="tiny">TenCheck {APP_VERSION} · web preview</p>
          <p className="muted">{DISCLAIMER}</p>
          <Link className="btn secondary" href="/paywall">Mock paywall</Link>
        </article>
      </section>
    </main>
  );
}
