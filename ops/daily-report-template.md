# TenCheck Daily Report Template

Fill one copy per calendar day in **America/Detroit**. Every metric must include a **value**, **source**, and **window**. If the source is disconnected, the window is immature, or the feed has not closed, the value is **no data yet** — never a guessed number.

Companion definitions: [`metrics-definitions.md`](./metrics-definitions.md).

---

## Header

| Field | Value |
| --- | --- |
| Report date | 27 Nov 2026 (America/Detroit) |
| Status | Pre-launch. No TenCheck analytics or billing data. |
| Prepared from | Connector check only. No sources queried for numbers. |
| Conversion window N | **Unset** (open decision) |

---

## Today's report (27 Nov 2026, America/Detroit)

All values are **no data yet**. Missing sources are listed on each row and summarized at the bottom.

| Metric | Value | Source | Window | Missing source |
| --- | --- | --- | --- | --- |
| Installs | no data yet | App Store Connect / Google Play Console | Calendar day 27 Nov 2026 (America/Detroit) | App Store Connect; Google Play Console. App analytics (first_open cross-check) also missing; analytics tool not chosen. |
| Active users (DAU) | no data yet | App analytics | Calendar day 27 Nov 2026 (America/Detroit) | App analytics tool not chosen and not connected. |
| Active users (WAU) | no data yet | App analytics | Trailing 7 days ending 27 Nov 2026 (America/Detroit) | App analytics tool not chosen and not connected. |
| Active users (MAU) | no data yet | App analytics | Trailing 28 days ending 27 Nov 2026 (America/Detroit) | App analytics tool not chosen and not connected. |
| Scans, total | no data yet | App analytics (completions), entitlement joined from RevenueCat | Calendar day 27 Nov 2026 (America/Detroit) | App analytics; RevenueCat. |
| Scans, free | no data yet | App analytics + RevenueCat entitlement at submit time | Calendar day 27 Nov 2026 (America/Detroit) | App analytics; RevenueCat. |
| Scans, paid | no data yet | App analytics + RevenueCat entitlement at submit time | Calendar day 27 Nov 2026 (America/Detroit) | App analytics; RevenueCat. |
| Free-to-paid conversion | no data yet | App analytics (3-scan paywall-hit cohort) + RevenueCat (paid start within N days) | Cohort day, outcome window N days — **N not set** | App analytics; RevenueCat. N is an open decision, so the window itself is incomplete. |
| Plan mix, monthly vs annual | no data yet | RevenueCat (snapshot of active paid subscribers) | End of day 27 Nov 2026 (America/Detroit) | RevenueCat. Stripe not connected (only needed if a web plan exists). |
| Gross MRR | no data yet | RevenueCat; annual plans at $79/12 | Snapshot at end of 27 Nov 2026 (America/Detroit) | RevenueCat. |
| New MRR | no data yet | RevenueCat | Calendar day 27 Nov 2026 (America/Detroit) | RevenueCat. |
| Churned MRR | no data yet | RevenueCat | Calendar day 27 Nov 2026 (America/Detroit) | RevenueCat. |
| Refunds, count | no data yet | RevenueCat, reconciled to App Store Connect / Google Play Console (and Stripe if used) | Calendar day 27 Nov 2026 (America/Detroit), refund post time | RevenueCat; App Store Connect; Google Play Console; Stripe (if web billing is used). |
| Refunds, $ | no data yet | Same as refunds count (cash refunded, not $79/12) | Calendar day 27 Nov 2026 (America/Detroit), refund post time | RevenueCat; App Store Connect; Google Play Console; Stripe (if web billing is used). |
| Cancellations | no data yet | RevenueCat | Calendar day 27 Nov 2026 (America/Detroit) | RevenueCat. |
| Cost per scan | no data yet | AI provider billing + infra invoices, divided by completed scans from app analytics | Calendar day 27 Nov 2026 (America/Detroit), or provider billing period if daily allocation is not available | AI provider billing; infra cost export; app analytics. |
| Gross margin per subscriber | no data yet | RevenueCat (revenue, refunds, subscribers) + cost-per-scan sources; store commission only if Net reporting is chosen | Calendar month Nov 2026 (America/Detroit) — daily allocation not available | RevenueCat; AI provider billing; infra cost export; App Store Connect / Google Play Console if Net margin is chosen. |

---

## Missing data sources (as of 27 Nov 2026, America/Detroit)

Checked installed connectors with a pattern search for `revenuecat`, `stripe`, `analytics`, `posthog`, `mixpanel`, and `amplitude`, plus the full MCP server list. Nothing was connected. Nothing was installed or authenticated as part of this check.

| Needed for TenCheck metrics | Status |
| --- | --- |
| App analytics (PostHog, Mixpanel, Amplitude, or first-party) | **Missing.** Tool not chosen. PostHog, Mixpanel, and Amplitude plugins exist in the catalog but are not installed. |
| RevenueCat | **Missing.** Plugin is in the catalog but not installed. |
| Stripe | **Missing.** Plugin is in the catalog but not installed. Only required if TenCheck sells a web/non-store plan. |
| App Store Connect | **Missing.** No connector. |
| Google Play Console | **Missing.** No connector. |
| AI provider billing (model/API cost) | **Missing.** No billing connector for the scan model provider. |
| Infra cost export | **Missing** as a TenCheck cost source. A Vercel connector is installed for this account, but it has not been identified as TenCheck's production infra or a cost feed. |

Connected connectors that are **not** TenCheck metric sources: Vercel, Gmail, Beehiiv, Composio, Slack, Neon, GitHub, Origin. A Finance connector exists but needs authentication and is not a TenCheck billing source. Beehiiv website analytics is not in-app TenCheck analytics.

---

## Blank template (copy for a later day)

```
# TenCheck daily report
Report date: YYYY-MM-DD (America/Detroit)
Status:
Conversion window N:

| Metric | Value | Source | Window | Notes / missing source |
| --- | --- | --- | --- | --- |
| Installs |  | App Store Connect / Google Play Console | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Active users (DAU) |  | App analytics | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Active users (WAU) |  | App analytics | Trailing 7 days ending YYYY-MM-DD (America/Detroit) |  |
| Active users (MAU) |  | App analytics | Trailing 28 days ending YYYY-MM-DD (America/Detroit) |  |
| Scans, total |  | App analytics + RevenueCat entitlement | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Scans, free |  | App analytics + RevenueCat entitlement | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Scans, paid |  | App analytics + RevenueCat entitlement | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Free-to-paid conversion |  | App analytics paywall-hit cohort + RevenueCat paid start | Cohort date; N-day outcome window | Leave as "no data yet" until N is set and the cohort is mature |
| Plan mix, monthly vs annual |  | RevenueCat snapshot | End of day YYYY-MM-DD (America/Detroit) |  |
| Gross MRR |  | RevenueCat; annual = $79/12 | Snapshot at end of YYYY-MM-DD (America/Detroit) |  |
| New MRR |  | RevenueCat | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Churned MRR |  | RevenueCat | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Refunds, count |  | RevenueCat + store / Stripe cash | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Refunds, $ |  | RevenueCat + store / Stripe cash | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Cancellations |  | RevenueCat | Calendar day YYYY-MM-DD (America/Detroit) |  |
| Cost per scan |  | AI provider billing + infra / completed scans | Calendar day or provider billing period |  |
| Gross margin per subscriber |  | RevenueCat + cost sources | Calendar month YYYY-MM (America/Detroit) |  |
```

Rule: if any cell would require an estimate, write **no data yet** and name the missing source.
