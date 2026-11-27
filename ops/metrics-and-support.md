# TenCheck metrics and support (preview)

**Date:** 27 Nov 2026 (America/Detroit)
**Status:** Preview source-of-truth document. The GitHub repo does not exist yet, so this file lives at `/workspace/tencheck-ops/ops/metrics-and-support.md` until it can be committed as `ops/metrics-and-support.md`.
**Companions:** `/workspace/tencheck-metrics/metrics-definitions.md`, `/workspace/tencheck-metrics/daily-report-template.md`, [`faq-draft.md`](./faq-draft.md), [`disclaimer-draft.md`](./disclaimer-draft.md).
**Rule:** Do not invent or backfill numbers. If the events table is empty, a query window has no rows, or a source is not connected, the value is **no data yet**.

**Schema confirmed (preview, 27 Nov 2026):** the API database uses this exact shape: `events(event_name text not null, user_id text not null, scan_id text, ts timestamptz not null, props jsonb)`. Defined in `apps/web/src/server/schema.ts`. Local default is SQLite with `props` stored as JSON text (`json_extract` / `json()`); the §4 queries are Postgres (`jsonb`, `AT TIME ZONE`, `FILTER`). Against the SQLite default, run `pnpm --filter @tencheck/web events` or `ops/funnel-sqlite.sql`. Set `DATABASE_URL` to Postgres to run §4 as written. `sandbox_purchase_completed` also sets `props.mock = true` so preview conversions cannot be mistaken for real receipts. Preview **free-to-paid conversion N = 35 days**, measured from a user's **first `scan_started`** to `sandbox_purchase_completed` (see §4.6). In-app feedback is stored in `feedback(id, user_id, scan_id, category, message, app_version, platform, created_at)` with a `feedback_submitted` event; no email address is collected.

---

## 1. Source of truth (preview)

For the preview period, the source of truth for scan, verdict, share-card, paywall, and sandbox-purchase activity is **TenCheck's own API database `events` table**, written by TenCheck Engineer. **No outside analytics account** (PostHog, Mixpanel, Amplitude, or similar) will be used for the preview.

This is a preview-period decision. It uses the first-party backend log option noted in `metrics-definitions.md` (open decision 2). It does not connect RevenueCat, Stripe live billing, App Store Connect, Google Play Console, or AI-provider billing. Production daily-report rows that depend on those sources remain **no data yet**, per the daily report template.

Sandbox purchases recorded here are test transactions. They are not paid conversions, not new MRR, and must not be copied into a production daily report as revenue.

Reporting timezone remains **America/Detroit**. A calendar day is midnight-to-midnight in that zone, not UTC, consistent with `metrics-definitions.md`.

### Assumed table schema (unconfirmed)

The schema below is **assumed** until the TenCheck repo confirms it. Do not treat column names, nullability, or types as final. When the repo exists, update this section to match the migration or schema file and cite that path.

```sql
-- ASSUMED until confirmed in the TenCheck repo
events (
  event_name text        not null,
  user_id    text        not null,
  scan_id    text,       -- expected on scan and result events; confirm whether paywall events always set it
  ts         timestamptz not null,
  props      jsonb
)
```

`ts` is the event timestamp. `props` holds optional properties. Identity follows `metrics-definitions.md`: a user is the app's stable signed-in or device account ID, unless a later decision says otherwise.

---

## 2. Event taxonomy

TenCheck Engineer agreed to these event names, each carrying a `user_id`, a `scan_id` (nullable where noted), and a timestamp.

| Event name | When it fires | Required fields | Recommended `props` |
| --- | --- | --- | --- |
| `scan_started` | The user begins a pre-grade job (starts front/back capture for that job). | `user_id`, `scan_id`, `ts` | none required |
| `scan_completed` | TenCheck returns a terminal result for that job. | `user_id`, `scan_id`, `ts` | `model_version`, `cost_usd`, `grade_low`, `grade_high`, `confidence`, `reshoot_required` |
| `verdict_shown` | The submit / don't-submit verdict (or a reshoot verdict) is shown, after fees. | `user_id`, `scan_id`, `ts` | none required |
| `share_card_created` | A shareable result card is generated for that scan. | `user_id`, `scan_id`, `ts` | none required |
| `share_card_shared` | The user actually shares the card (for example, the system share sheet completes). This is not the same as creating the card. | `user_id`, `scan_id`, `ts` | none required |
| `paywall_viewed` | The paywall is shown. | `user_id`, `ts`; `scan_id` if a scan triggered the wall | none required |
| `sandbox_purchase_completed` | A sandbox or test-mode purchase completes. | `user_id`, `ts`; `scan_id` if a scan triggered the wall | `plan` (`monthly` or `annual`); `mock: true` on every mock paywall purchase |
| `feedback_submitted` | The in-app feedback form is saved to the `feedback` table. | `user_id`, `ts`, `category`, `app_version`; `scan_id` optional | `category` (`bug` / `feature` / `billing` / `other`), `app_version` |

### Alignment with the metrics definitions

A **completed scan** in `metrics-definitions.md` is a pre-grade job where the user submitted a card image (or image set) and TenCheck returned a terminal result. Preview count of completed scans is the count of `scan_completed` events. `scan_started` is an attempt, not a completed scan.

Free vs paid scan splits, MRR, and refunds still follow `metrics-definitions.md`. Those formulas need entitlement and billing sources that are not connected. For the preview, do not derive production free/paid splits or MRR from the events table, and do not treat `sandbox_purchase_completed` as a **paid** start in a production daily report.

**Preview conversion (this doc):** free-to-paid for the preview is a **35-day** window from a user's **first `scan_started`** to their first `sandbox_purchase_completed`. That is an explicit preview decision (N = 35). It is a sandbox conversion, not RevenueCat/Stripe paid conversion. Production daily-report conversion remains **no data yet** until a live billing source exists. The production cohort in `metrics-definitions.md` (first 3-scan paywall hit) is not used for this preview metric.

`cost_usd` on `scan_completed` is an internal meter for model or API cost on that job. It is useful for dogfood traces. It is not a substitute for AI-provider billing plus infra invoices in the production cost-per-scan metric.

### Known gaps (not in the agreed set)

The Day 1 launch-plan taxonomy also mentioned a standalone error event and finer capture steps (both sides accepted, grade returned). Those are not in the agreed names. `scan_completed` covers a terminal grade result. `feedback_submitted` was added with the in-app feedback form. If Engineer later adds `error` or a `session_id`, record them here; do not invent them in queries until they exist.

---

## 3. The scan → verdict → share-card funnel

This is the first-session "aha" funnel from the 72-hour plan: scan, then verdict, then share card. Monetization events are instrumented alongside it, but they are not steps in the aha funnel.

### Step by step

1. **Start the scan.** `scan_started` opens a job and mints (or reuses) a `scan_id`. The user photographs the front and back.
2. **Finish the scan.** `scan_completed` fires when a terminal result is returned for that `scan_id`. Recommended properties record the model version, the internal cost, the predicted grade range (`grade_low`, `grade_high`), `confidence`, and whether a reshoot is required. This is the completed-scan step.
3. **Show the verdict.** `verdict_shown` fires when the user sees the submit / don't-submit decision after fees, for the same `scan_id`. If `reshoot_required` is true, the verdict is "reshoot," not submit or don't-submit. The event still counts as verdict shown.
4. **Create the share card.** `share_card_created` fires when the shareable result card is generated for that `scan_id`.
5. **Share the card.** `share_card_shared` fires only if the user actually shares it. Creating the card without sharing stops at step 4, which is still a successful aha completion as defined below.

Paywall walk (preview only, sandbox only):

6. **View the paywall.** `paywall_viewed` fires when the wall is shown, including a 3-free-scan wall and a tester walking the sandbox paywall.
7. **Complete a sandbox purchase.** `sandbox_purchase_completed` fires when the test checkout completes. Set `props->>'plan'` to `monthly` or `annual`. This proves the sandbox path; it is not live revenue.

### How to measure it

Use `scan_id` as the unit for step-through rates:

- Of distinct `scan_id` values with `scan_started` in the window, how many also have `scan_completed`, `verdict_shown`, `share_card_created`, and `share_card_shared`?
- A scan advances a step only when the later event has the **same** `scan_id`.

There is no `session_id` in the agreed properties, so "first session" is approximated as the user's **first calendar day** in America/Detroit that has any event:

- A user **completes the aha funnel on their first day** if, on that first calendar day, at least one `scan_id` has `scan_completed`, `verdict_shown`, and `share_card_created`.
- `share_card_shared` is reported as a follow-on rate, not required for aha completion.
- Until at least one dogfood session has written events, every funnel count is **no data yet**. Do not publish a rate from an empty table.

Preview and dogfood traffic should be kept out of later production reports (recommended in `metrics-definitions.md`, open decision 10). When production reporting starts, filter these preview users or mark the environment in `props` if Engineer adds one.

---

## 4. Example SQL (against the assumed schema)

All queries assume `events(event_name, user_id, scan_id, ts, props jsonb)`. Replace bind parameters before running. These examples return whatever is in the table; they are not a source of made-up counts.

### 4.1 Events from one dogfood session

Use the tester's known `user_id` and the start and end times they recorded for the session.

```sql
SELECT
  event_name,
  user_id,
  scan_id,
  ts AT TIME ZONE 'America/Detroit' AS ts_et,
  props
FROM events
WHERE user_id = :user_id
  AND ts >= :session_start
  AND ts <  :session_end
ORDER BY ts, event_name;
```

If this returns no rows, the session is not visible in the source of truth. The result is **no data yet**, and the gap should be handed to TenCheck Engineer (see [Unbuilt: bug and feature logs](#7-unbuilt-bug-and-feature-logs)).

### 4.2 Required events and properties for one scan

```sql
SELECT
  scan_id,
  bool_or(event_name = 'scan_started')              AS has_started,
  bool_or(event_name = 'scan_completed')            AS has_completed,
  bool_or(event_name = 'verdict_shown')             AS has_verdict,
  bool_or(event_name = 'share_card_created')        AS has_share_created,
  bool_or(event_name = 'share_card_shared')         AS has_share_shared,
  bool_or(event_name = 'paywall_viewed')            AS has_paywall,
  bool_or(event_name = 'sandbox_purchase_completed') AS has_sandbox_purchase,
  min(ts) FILTER (WHERE event_name = 'scan_started')               AS started_at,
  min(ts) FILTER (WHERE event_name = 'scan_completed')             AS completed_at,
  min(ts) FILTER (WHERE event_name = 'verdict_shown')              AS verdict_at,
  min(ts) FILTER (WHERE event_name = 'share_card_created')         AS share_created_at,
  min(ts) FILTER (WHERE event_name = 'share_card_shared')          AS share_shared_at
FROM events
WHERE scan_id = :scan_id
GROUP BY scan_id;
```

Recommended properties on the `scan_completed` row for that `scan_id`:

```sql
SELECT
  props->>'model_version'                         AS model_version,
  props->>'cost_usd'                              AS cost_usd,
  props->>'grade_low'                             AS grade_low,
  props->>'grade_high'                            AS grade_high,
  props->>'confidence'                            AS confidence,
  props->>'reshoot_required'                      AS reshoot_required
FROM events
WHERE scan_id = :scan_id
  AND event_name = 'scan_completed'
ORDER BY ts
LIMIT 1;
```

### 4.3 Scan-funnel counts for a calendar day

```sql
WITH window AS (
  SELECT
    timezone('America/Detroit', :day::timestamp)              AS start_ts,
    timezone('America/Detroit', :day::timestamp + interval '1 day') AS end_ts
),
started AS (
  SELECT DISTINCT e.scan_id
  FROM events e, window w
  WHERE e.event_name = 'scan_started'
    AND e.scan_id IS NOT NULL
    AND e.ts >= w.start_ts
    AND e.ts <  w.end_ts
)
SELECT
  (SELECT count(*) FROM started) AS scan_started,
  count(*) FILTER (WHERE c.scan_id IS NOT NULL) AS scan_completed,
  count(*) FILTER (WHERE v.scan_id IS NOT NULL) AS verdict_shown,
  count(*) FILTER (WHERE sc.scan_id IS NOT NULL) AS share_card_created,
  count(*) FILTER (WHERE ss.scan_id IS NOT NULL) AS share_card_shared
FROM started s
LEFT JOIN (
  SELECT DISTINCT scan_id FROM events WHERE event_name = 'scan_completed'
) c ON c.scan_id = s.scan_id
LEFT JOIN (
  SELECT DISTINCT scan_id FROM events WHERE event_name = 'verdict_shown'
) v ON v.scan_id = s.scan_id
LEFT JOIN (
  SELECT DISTINCT scan_id FROM events WHERE event_name = 'share_card_created'
) sc ON sc.scan_id = s.scan_id
LEFT JOIN (
  SELECT DISTINCT scan_id FROM events WHERE event_name = 'share_card_shared'
) ss ON ss.scan_id = s.scan_id;
```

If `scan_started` is 0, report **no data yet**, not a 0% conversion rate for later steps.

### 4.4 First-day aha completion

```sql
WITH first_day AS (
  SELECT
    user_id,
    (min(ts) AT TIME ZONE 'America/Detroit')::date AS first_day_et
  FROM events
  GROUP BY user_id
),
first_day_events AS (
  SELECT e.*
  FROM events e
  JOIN first_day f ON f.user_id = e.user_id
  WHERE (e.ts AT TIME ZONE 'America/Detroit')::date = f.first_day_et
),
completed_scans AS (
  SELECT scan_id, user_id
  FROM first_day_events
  WHERE event_name = 'scan_completed'
    AND scan_id IS NOT NULL
  INTERSECT
  SELECT scan_id, user_id
  FROM first_day_events
  WHERE event_name = 'verdict_shown'
    AND scan_id IS NOT NULL
  INTERSECT
  SELECT scan_id, user_id
  FROM first_day_events
  WHERE event_name = 'share_card_created'
    AND scan_id IS NOT NULL
)
SELECT
  (SELECT count(*) FROM first_day) AS users_with_any_event,
  count(DISTINCT user_id) AS users_completing_aha_on_first_day
FROM completed_scans;
```

Leave the rate uncomputed until both counts have a real source and a mature window. An empty table is **no data yet**.

### 4.5 Sandbox paywall walk (not revenue)

```sql
SELECT
  count(*) FILTER (WHERE event_name = 'paywall_viewed') AS paywall_viewed,
  count(*) FILTER (WHERE event_name = 'sandbox_purchase_completed') AS sandbox_purchase_completed,
  count(*) FILTER (
    WHERE event_name = 'sandbox_purchase_completed'
      AND props->>'plan' = 'monthly'
  ) AS sandbox_monthly,
  count(*) FILTER (
    WHERE event_name = 'sandbox_purchase_completed'
      AND props->>'plan' = 'annual'
  ) AS sandbox_annual
FROM events
WHERE ts >= :start_ts
  AND ts <  :end_ts;
```

Label any write-up of these counts as sandbox or test-mode. Do not call them MRR, paid conversions, or plan mix for a production report.

### 4.6 Preview free-to-paid conversion (N = 35 days)

Cohort: users whose **first** `scan_started` is in the reporting window (or all users, for a running rate). Converted: those users whose first `sandbox_purchase_completed` falls in `[first_scan_started_at, first_scan_started_at + 35 days)`. Purchases before the first scan, or after day 35, do not count. `props.mock = true` on mock receipts; this is **not** production paid conversion.

```sql
WITH first_scan AS (
  SELECT user_id, min(ts) AS first_scan_started_at
  FROM events
  WHERE event_name = 'scan_started'
  GROUP BY user_id
),
first_purchase AS (
  SELECT user_id, min(ts) AS purchased_at
  FROM events
  WHERE event_name = 'sandbox_purchase_completed'
  GROUP BY user_id
)
SELECT
  count(*) AS cohort_users,
  count(*) FILTER (
    WHERE p.purchased_at IS NOT NULL
      AND p.purchased_at >= f.first_scan_started_at
      AND p.purchased_at <  f.first_scan_started_at + interval '35 days'
  ) AS converted_users
FROM first_scan f
LEFT JOIN first_purchase p ON p.user_id = f.user_id;
```

Report conversion as a **final** rate only for users whose first `scan_started` is at least 35 days old. Younger cohorts may be shown as "in window." An empty table is **no data yet**. Do not copy this sandbox rate into Gross MRR or the production free-to-paid line.

---

## 5. Dogfood check: confirming events from one session are visible

Done, for this document, means a preview dogfood session can be read back from the `events` table. Until that query returns the session's rows, the metric source is named but not yet proven.

**How to run the check**

1. Record the tester, platform (iPhone preview via Expo Go, Android preview, or web preview), preview build or link, `user_id`, and the session start and end times in America/Detroit. Also record each `scan_id` the UI or logs show, if available.
2. Walk the path being tested. A full-path dogfood, per the launch plan, includes front and back capture, a grade prediction, values, a verdict, a share card, and a sandbox paywall walk.
3. Run the query in [4.1](#41-events-from-one-dogfood-session) against the API database. The source of truth is that table, not a screenshot of the phone alone.
4. Confirm the expected events are present for the same `user_id` and, for scan-scoped steps, the same `scan_id`. Timestamps should be in a sensible order (`scan_started`, then `scan_completed`, then `verdict_shown`, then `share_card_created`, then `share_card_shared` if they shared, then `paywall_viewed` and `sandbox_purchase_completed` if that walk was part of the session).
5. On `scan_completed`, confirm the recommended properties are populated (`model_version`, `cost_usd`, `grade_low`, `grade_high`, `confidence`, `reshoot_required`). On `sandbox_purchase_completed`, confirm `plan` is `monthly` or `annual`.
6. Save the query result (or a redacted trace) next to this doc once the repo exists, and date it. Do not paste secrets, auth tokens, or live payment keys into the trace.

**What "visible" means.** The session is visible when the query returns the events that were supposed to fire, with the required fields. Missing events, missing `scan_id`s, out-of-order times that contradict the walk, or a completed scan with no recommended properties should be logged as a bug and handed to TenCheck Engineer through the Chief of Staff.

**What not to do.** Do not fill funnel counts from memory or from a screen recording alone. Do not treat a sandbox receipt as a production billing event. If the table cannot be queried yet (repo, database, or instrumentation not ready), say **no data yet** and name the blocker.

As of 27 Nov 2026 (America/Detroit), no dogfood trace is attached. The events table has not been confirmed in a repo. Result: **no data yet**.

---

## 6. Preview support path

The preview support channel is the **in-app feedback form** (web `/feedback`, mobile Feedback screen, linked from Settings and the result screen). It writes to the first-party `feedback` table and emits `feedback_submitted`. **No email address is collected. No outside support tool is used.**

Until a later Alex decision adds an email or vendor:

- Preview testers are the internal team and Alex, not a public customer list.
- Issues stay in the `feedback` table, TenCheck HQ, or Alex's own chat with Support & Metrics.
- Do not email, DM, or otherwise message anyone outside the team about TenCheck support.

**What support can do in the preview**

- Point testers at the draft FAQ and disclaimer (both are drafts for legal review, not published copy).
- Explain sandbox-only payments: testers should not be charged real money during the preview.
- Collect bug reports and feature requests into the log described below.
- Explain how a person can *request* deletion of their preview data. Carrying out a deletion still needs Alex's approval in his own words in his own chat.

**What support must not do**

- Promise a live refund, a live subscription change, or a store listing that does not exist yet.
- Accept customer cards, or any physical cards, for grading-company submission.
- Publish the FAQ or disclaimer, or treat draft legal language as approved.
- Delete data, or tell a tester that deletion already happened, without Alex's approval.

If Alex later chooses an email address or an outside tool, add it here with the date of his decision. Until then, the in-app form is the only support path.

---

## 7. Unbuilt: bug and feature logs

**This section is not built yet.** There is no issue tracker, spreadsheet, or repo file for TenCheck bugs and feature requests as of 27 Nov 2026 (America/Detroit).

Intended path, once the repo exists:

1. A tester reports a bug or a feature request through the preview support path (or, while that is TBD, through TenCheck HQ or Alex).
2. Support & Metrics writes a dated entry in a repo file (suggested: `ops/issue-log.md`, with a clear bug vs feature label, platform, preview build, steps, expected vs actual, and a link to any event trace).
3. The Chief of Staff hands the item to TenCheck Engineer as an objective. Support & Metrics does not assign engineering work directly.
4. When Engineer fixes it, the log entry is updated with the PR or preview link. Status claims need that proof.

Do not open a public tracker that would notify or invite people outside the team. Do not promise response times. Deletions and any other irreversible action still wait for Alex.

---

## 8. Relationship to production reporting

Keep using `metrics-definitions.md` and `daily-report-template.md` for formal daily metrics. This preview doc does not replace those definitions.

Still open, and still blocking real rates in the daily report:

- Conversion window **N for production** (paywall-hit cohort in `metrics-definitions.md`). **Preview N is set: 35 days from first `scan_started` to `sandbox_purchase_completed`.**
- Whether production reporting later moves off this first-party table to a chosen analytics tool.
- Gross vs net MRR, MAU window, trials, web/Stripe billing, qualifying "active" event, infra allocation, and margin recognition, as listed in `metrics-definitions.md`.
- Exclusion of pre-release traffic from production reports (recommended: exclude).

When the repo confirms the `events` schema, update [Assumed table schema](#assumed-table-schema-unconfirmed) and cite the confirming file. Until events from a dogfood session are visible, the Day 3 handoff for this workstream is incomplete on the "events visible" check, even though the source is named here.
