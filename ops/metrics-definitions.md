# TenCheck Metrics Definitions

TenCheck is Alex Nichols's AI pre-grader app for Pokémon and sports cards. Pricing at launch: **3 free scans**, then **$9.99/month** or **$79/year**. The product is pre-launch. These definitions exist so later reports use one formula per metric. Until a source of truth is connected and emitting events, every measured value is **no data yet**. Do not invent or backfill numbers.

- **Reporting timezone:** America/Detroit. A "calendar day" is midnight-to-midnight in this zone, not UTC.
- **Currency:** USD.
- **List prices used in formulas:** monthly = `$9.99`; annual = `$79.00`. Annual plans are normalized to monthly MRR as `$79 / 12` (exactly `$6.58\overline{3}`, report as `$6.5833` when a decimal is required).
- **Identity:** unless a later decision says otherwise, a "user" is the app's stable signed-in or device account ID, not an Apple/Google family member who only inherited access.

## Source-of-truth map

| Domain | Primary source | Reconciliation / fallback |
| --- | --- | --- |
| Installs | App Store Connect / Google Play Console | App analytics `first_open` / first-install event, after de-duplicating restores |
| Active users, scan events, paywall-hit cohort | App analytics (tool not yet chosen) | App backend event log, if one is instrumented |
| Subscriptions, plan mix, MRR, new/churned MRR, refunds, cancellations | RevenueCat | Stripe (only if TenCheck sells a web or non-store plan there); App Store Connect / Google Play Console for store-level cash and refund checks |
| Cost per scan | AI provider billing (model/API) plus infra invoices | Internal usage meters for token/request counts; scan counts still come from app analytics |

As of 27 Nov 2026 (America/Detroit), **none of these TenCheck sources are connected**. Installed connectors (Vercel, Gmail, Beehiiv, Composio, Slack, Neon, GitHub, Origin; Finance exists but is not authenticated) are not TenCheck app analytics, RevenueCat, Stripe, App Store Connect, Google Play Console, or AI-provider billing. Beehiiv website analytics and Vercel product analytics drains are not substitutes for TenCheck in-app metrics. See [Open decisions](#open-decisions).

## Global edge-case rules

Apply these to every subscription and revenue metric unless a metric section overrides them.

1. **Trials.** A free trial, introductory offer, or $0 billing period does **not** count as a paid conversion, new paid subscriber, or MRR. MRR and paid conversion start at the first captured paid charge for that subscription. If TenCheck launches with only the 3-scan allowance and no store trial, this rule is dormant until a trial is offered.
2. **Refunds in the window.** A refund posted in the reporting window reduces refund dollars (and refund count) in that window. If the original purchase was also in the window, remove that subscription from new MRR and from the converted side of free-to-paid conversion. If the original purchase was in a prior window, do not revise the historical daily report; record the refund in the current window only, and drop the subscription from current MRR.
3. **Annual plans in MRR.** Each active paid annual subscription contributes `$79 / 12` to MRR, not `$79`. Do not recognize the full annual charge as one month of MRR.
4. **Family Sharing.** Access granted through Apple Family Sharing (or any equivalent Play family/library share) does **not** create a second paying subscriber, a second conversion, or additional MRR. Count MRR and conversion on the purchaser's account only. Family members who scan may appear in active users and scan counts, but their scans are not a free-to-paid conversion.
5. **Restores.** A "Restore purchases" action, reinstall, device transfer, or receipt refresh is not a new install of the paid plan, not new MRR, and not a new conversion. Re-attach the existing entitlement. A reinstall may be a new install in store console data; prefer first-time installer reports and de-duplicate against prior receipts when measuring user-level installs.

---

## 1. Installs

**Definition.** The number of first-time installations of the TenCheck app on a platform (iOS, Android, and any later store). A reinstall or restore on a device that already installed TenCheck is not a new install.

**Formula.**

```
installs(window) = count of first-time installs with install_at in the window
installs = installs_ios + installs_android + installs_other
```

**Source of truth.** App Store Connect and Google Play Console (first-time installs). App analytics `first_open` is a diagnostic cross-check only; it can over-count restores and under-count users who install but never open the app.

**Time window.** Primary: calendar day in America/Detroit. Also report trailing 7 days and trailing 28 days. Store consoles may lag by a day; if the vendor's day is still closing, the daily report must say the figure is preliminary or **no data yet**.

**Edge cases.** Restores and reinstalls are excluded from first-time installs. Family Sharing does not create an install for the purchaser, though a family member's device may still be a first-time install of the binary. Pre-launch TestFlight / internal-track builds are excluded from production install counts, or reported on a separate "pre-release" line if they must be shown.

---

## 2. Active users

**Definition.** Unique users who open the app or record at least one instrumented foreground session in the window. This is a product-usage metric, not a paid-subscriber metric. Report daily, weekly, and monthly active users as separate numbers.

**Formula.**

```
DAU(day)  = unique user_id with at least one qualifying session on that calendar day
WAU(day)  = unique user_id with at least one qualifying session in the trailing 7 calendar days ending that day
MAU(day)  = unique user_id with at least one qualifying session in the trailing 28 calendar days ending that day
```

The 28-day MAU window is the default so the period is exact; switching to a 30-day or calendar-month MAU is an open decision and must be applied consistently if changed.

**Source of truth.** App analytics.

**Time window.** DAU: calendar day. WAU: trailing 7 days. MAU: trailing 28 days (default). All windows close at the end of the reporting day in America/Detroit.

**Edge cases.** A restore or reinstall does not by itself create an active user; a session must occur. Family-sharing users who open the app do count as active users. Background refresh, push-notification receipts, and server-only events do not count. Do not treat "active subscriber" (entitlement still valid) as "active user."

---

## 3. Scans (free vs paid)

**Definition.** A **scan** is one completed pre-grade job: the user submitted a card image (or image set for that job) and TenCheck returned a terminal result (success or a billed/attempted failure that consumed the attempt). Scans are split by the entitlement in force at submit time.

- **Free scan:** a completed scan charged against the 3-scan free allowance, by a user who does not have an active paid entitlement (and is not in a state that should be treated as paid, such as a refunded period after entitlement was revoked).
- **Paid scan:** a completed scan by a user with an active paid monthly or annual entitlement at submit time.

**Formula.**

```
scans_total(window) = count of completed scans with completed_at in the window
scans_free(window)  = count of completed scans in the window where entitlement = free_allowance
scans_paid(window)  = count of completed scans in the window where entitlement = paid_monthly or paid_annual
scans_total         = scans_free + scans_paid
```

If a scan is later reclassified (for example a refund revokes paid entitlement), do not rewrite historical daily scan counts; keep the entitlement as of submit time.

**Source of truth.** App analytics (or the app backend event log, if that is where scan completion is recorded). Entitlement state at submit time is joined from RevenueCat (or Stripe, if a web plan exists).

**Time window.** Primary: calendar day. Also trailing 7 days and trailing 28 days.

**Edge cases.** Retries or duplicate submits for the same job count as one scan if the user is not charged an extra allowance unit; if a retry consumes another allowance unit or another model call that the product treats as a new attempt, count it as another scan and include the extra cost in cost per scan. Family-sharing users can generate paid scans against the purchaser's entitlement; those scans are paid, not free, and do not grant the family member a new free allowance. Restores must not reset the 3-scan free allowance. Scans during a $0 trial, if a trial is added, are not paid scans; track them as `scans_trial` rather than folding them into free or paid until that product decision is made.

---

## 4. Free-to-paid conversion

**Definition.** The share of the **paywall cohort** that starts a paid subscription within **N days**.

**Cohort (denominator).** A user enters the cohort on the timestamp they first **hit the 3-scan paywall** — that is, they have used the 3 free scans and are shown the paywall that blocks a fourth scan. A user is counted once, on their first paywall-hit date. Seeing a marketing paywall before using 3 scans does not enter this cohort.

**Converted (numerator).** A cohort user who starts a **paid** monthly or annual subscription (first captured paid charge, not a restore, not Family Sharing access, not a $0 trial start) with `paid_at` in `[paywall_hit_at, paywall_hit_at + N days]`. If that subscription is fully refunded in the same N-day window, the user is not converted.

**N is an open decision.** It is not set in this document. Until Alex chooses N, any conversion rate is **no data yet** (the formula is defined; the window length is not). A reasonable candidate is 35 days, which matches RevenueCat's published download-to-paid window, but TenCheck's cohort is paywall-hit users, not downloaders, so the rates are not directly comparable to the 10.7% hard-paywall benchmark below.

**Formula.**

```
cohort(d)     = users whose first 3-scan paywall hit occurred on calendar day d
converted(d)  = users in cohort(d) with a qualifying paid start within N days
                  and without a full refund of that start inside the same N days
conversion(d) = converted(d) / cohort(d)
```

Report conversion only for cohort days that have had a full N days to mature. Immature cohorts may be shown as "in window" with the count of conversions so far, never as a final rate.

**Source of truth.** Denominator: app analytics (paywall-hit / fourth-scan-blocked event). Numerator: RevenueCat paid-subscription start (Stripe only for a web plan, if any). Refunds: RevenueCat, reconciled to Stripe or App Store Connect / Google Play Console when a refund posts only at the store.

**Time window.** Cohort date is a calendar day. Outcome window is N days from each user's paywall-hit timestamp. Also roll up weekly and 28-day cohort groups using the same N.

**Edge cases.** Restores of an already-paid account are not conversions, even if the paywall is shown before the restore completes. Family Sharing recipients who hit a paywall and then unlock via the purchaser's family share are not conversions. A user who subscribes without hitting the 3-scan paywall (for example from a settings paywall after 0–2 scans) is **not** in this cohort; track that path as a separate optional "early subscribe" funnel, not as free-to-paid conversion here. Plan changes (monthly to annual) after conversion do not create a second conversion.

---

## 5. Plan mix (monthly vs annual)

**Definition.** The split of **active paid subscribers** at the end of the window between the $9.99 monthly plan and the $79 annual plan. This is a subscriber-count mix, not a revenue mix. A revenue mix can be derived from MRR but is a different number and must be labeled as such.

**Formula.**

```
subscribers_active = subscribers_monthly + subscribers_annual
mix_monthly        = subscribers_monthly / subscribers_active
mix_annual         = subscribers_annual  / subscribers_active
```

Counts are taken at the window close (end of day in America/Detroit). Only paid, unexpired, non-fully-refunded entitlements are included.

**Source of truth.** RevenueCat. Stripe if a web plan exists. App Store Connect / Google Play Console can reconcile store product IDs but are not the subscriber-level source.

**Time window.** Point-in-time snapshot at the end of the calendar day. Optionally also end of trailing 7 / 28 days (same snapshot definition, not an average).

**Edge cases.** Trials are excluded until the first paid charge. A canceled but still-in-term subscription remains in the mix until it expires. After a full refund, the subscriber is removed immediately. Family Sharing members are not subscribers. Restores do not move mix. A downgrade or upgrade is reflected in the snapshot from the effective time of the new plan; do not double-count during a scheduled plan change: count the plan that is billed/entitled at the snapshot instant.

---

## 6. MRR (monthly recurring revenue)

**Definition.** The run-rate of recurring subscription revenue from active paid TenCheck subscriptions at the end of the window, using list-price normalization. This is **Gross MRR** unless Alex later chooses to report Net MRR after store commissions and taxes. Do not mix gross and net in the same series.

**Formula.**

```
MRR_monthly_subs = count_active_paid_monthly * 9.99
MRR_annual_subs  = count_active_paid_annual  * (79 / 12)
Gross_MRR        = MRR_monthly_subs + MRR_annual_subs
```

`$79 / 12` is the required annual normalization. Do not use `$79 / 13` or a 30.4-day proration unless a later written decision changes this definition.

**Source of truth.** RevenueCat. Stripe only for web plans, if any. App Store Connect / Google Play Console are cash-received checks, not the MRR ledger (annual cash in a month is not that month's MRR).

**Time window.** Point-in-time snapshot at the end of the calendar day in America/Detroit. Also report the same snapshot at the end of the trailing 7th and 28th day for trend, plus a calendar-month close.

**Edge cases.** Trials contribute `$0`. Fully refunded subscriptions contribute `$0` from the refund timestamp. Canceled-but-active subscriptions still contribute until expiration. Family Sharing does not add MRR. Restores do not add MRR. Partial refunds: reduce that subscription's MRR in proportion to the refunded portion of the current billing period, or remove it entirely if the entitlement is revoked (follow RevenueCat's entitlement state). Promo or intro prices, if introduced, use the **current billed amount** normalized to a month (annual intro price / 12), not the standard list price, and should be footnoted. Store commission is excluded from Gross MRR; if Net MRR is later defined, subtract the actual commission from the developer agreement, not an assumed rate.

---

## 7. New MRR and churned MRR

**Definition.**

- **New MRR** is the Gross MRR added during the window from new paid starts and from expansion (for example a subscriber moving from monthly `$9.99` to annual `$79 / 12` when that change increases MRR).
- **Churned MRR** is the Gross MRR removed during the window because a paid entitlement expired or was revoked (including full refunds that drop MRR), plus contraction (for example annual → monthly when that change decreases MRR).

Cancellation *intent* without expiry is not churned MRR. That belongs in [Cancellations](#9-cancellations).

**Formula.**

```
New_MRR(window)     = sum of Gross MRR increments from qualifying new paid starts
                    + sum of Gross MRR increments from expansions
                    − New MRR later reversed by a full refund in the same window

Churned_MRR(window) = sum of Gross MRR removed at expiry or revocation
                    + sum of Gross MRR decrements from contractions
                    + Gross MRR removed by refunds of subscriptions that started before the window

Net_new_MRR(window) = New_MRR(window) − Churned_MRR(window)
```

A same-window start and full refund nets to `$0` new MRR and is not also counted as churned MRR (it is a refund, not churn).

**Source of truth.** RevenueCat (Stripe if a web plan exists). Refund timing reconciled to the store or Stripe when needed.

**Time window.** Calendar day, plus trailing 7 days and calendar month.

**Edge cases.** Trials converting to paid in the window are new MRR at the paid amount, not at trial start. Restores are not new MRR. Family Sharing is not new MRR. Annual new MRR is `$79 / 12`, not `$79`. Expiration of a canceled annual plan churns `$79 / 12`, on the expiry date, not on the cancel date.

---

## 8. Refunds (count and dollars)

**Definition.** Store or Stripe refunds of TenCheck subscription charges that **post** in the window, regardless of when the original charge occurred.

**Formula.**

```
refunds_count(window) = count of posted refund transactions in the window
refunds_usd(window)   = sum of refunded amount in USD in the window
```

Report both numbers every time. Do not convert an annual `$79` refund into `$79 / 12` for this metric; refund dollars are cash refunded. The MRR impact of that refund is handled under MRR / new / churned MRR.

**Source of truth.** RevenueCat as the subscription ledger, with cash-level reconciliation to App Store Connect, Google Play Console, and Stripe (if used). If two systems disagree, the store or Stripe cash record wins for dollars; RevenueCat wins for whether the entitlement was revoked.

**Time window.** Calendar day, trailing 7 days, and calendar month, based on refund **post** time in America/Detroit (convert from the vendor timestamp).

**Edge cases.** Partial refunds increment count by one and dollars by the partial amount. Reversed or failed refunds are excluded once the vendor marks them failed. Family Sharing does not create a separate refund. A refund after a restore is still a refund on the original purchase. Taxes withheld and then refunded follow the vendor's refunded-amount field; do not invent a tax add-on.

---

## 9. Cancellations

**Definition.** A cancellation is the event that a subscriber turns off auto-renew (or requests cancel) so the current period will be the last, while the paid entitlement may still be active until period end. This is not the same as churn. Churn / churned MRR happens when the entitlement actually ends.

**Formula.**

```
cancellations(window) = count of unique paid subscriptions that entered
                        auto-renew-off / canceled-but-active (or canceled-and-ended
                        the same day with no prior cancel event) in the window
```

Optionally also report `cancel_rate = cancellations(window) / subscribers_active at start of window`. That rate is not a default daily headline number until volumes are large enough to be stable.

**Source of truth.** RevenueCat (Stripe if a web plan exists). App Store Connect / Google Play Console can confirm a subset of store-initiated cancels but miss billing-engine timing.

**Time window.** Calendar day, trailing 7 days, and calendar month, based on the cancel event timestamp.

**Edge cases.** A cancel, then a resubscribe or re-enable before expiry, still counted as a cancellation in the window it was turned off; the resubscribe is not a cancel reversal in this metric (it may be new/expansion MRR or retained MRR, depending on whether the original entitlement lapsed). Trials canceled before a paid charge are trial cancels, reported separately if trials exist, not as paid cancellations. Family Sharing members cannot cancel the purchaser's subscription; only the purchaser's cancel counts. Restores do not count as cancels. A refund that revokes entitlement without a user cancel is a refund, not a cancellation, unless the vendor also logs a cancel event (do not double-count; prefer refund for the revenue path and only count a cancellation if auto-renew was turned off as its own event).

---

## 10. Cost per scan

**Definition.** Fully loaded variable delivery cost of a completed scan in the window: **model/API cost plus infra**, divided by completed scans. Infra means the cloud cost reasonably attributable to running scans (GPU/CPU inference hosts, functions, bandwidth, storage, queue, and database usage driven by scan volume). It does not include paid marketing, salaries, or app-store commissions.

**Formula.**

```
model_api_cost(window) = AI provider bill for TenCheck scan inference and related
                         API usage with usage time in the window
infra_cost(window)     = infra spend attributable to scan delivery in the window
cost_per_scan(window)  = (model_api_cost(window) + infra_cost(window))
                         / scans_total(window)
```

`scans_total` uses the [Scans](#3-scans-free-vs-paid) definition. Failed model calls that never produced a completed scan still belong in the numerator (they were spent) but not in the denominator.

If `scans_total(window) = 0`, report **no data yet** / undefined, not `$0`.

**Source of truth.** Numerator: AI provider billing (and usage exports) plus infra invoices or cost exports (for example the host, database, and object storage actually used in production). Denominator: app analytics scan completions. This metric is not a RevenueCat or Stripe figure.

**Time window.** Calendar day if usage-level billing is available; otherwise the provider's billing period (often calendar month) with a note that the daily figure is not yet allocatable. Also report trailing 7 days and calendar month.

**Edge cases.** Deduct billing credits or waived charges from the numerator only when the invoice actually reduces spend. Do not amortize a reserved-instance or monthly-minimum fee into a single day without a written allocation rule (open decision). Free and paid scans share the same cost-per-scan formula unless later split as a diagnostic. Trials and family-sharing scans are included in the denominator if they were completed scans. Refunds do not change historical cost per scan.

---

## 11. Gross margin per subscriber

**Definition.** Subscription gross margin earned per **active paid subscriber** in the window: net subscription revenue remaining after refunds (and after store commission if Net reporting is chosen) minus the scan-delivery cost incurred to serve those subscribers, divided by the subscriber base.

**Formula.**

```
subscription_revenue(window) = recognized recurring revenue in the window
                               (for margin, use cash or accrued net of refunds
                               posted in the window; see open decisions)
variable_cost(window)        = model_api_cost + infra_cost attributable to
                               scans by paid subscribers in the window
gross_margin_usd(window)     = subscription_revenue(window) − variable_cost(window)
gross_margin_per_subscriber  = gross_margin_usd(window) / average_paid_subscribers(window)
gross_margin_pct             = gross_margin_usd(window) / subscription_revenue(window)
```

`average_paid_subscribers` is the average of start-of-window and end-of-window active paid subscriber counts, or a daily average in a multi-day window. If `average_paid_subscribers = 0` or `subscription_revenue = 0`, margin % is undefined: report **no data yet**.

For a monthly subscriber, list revenue is `$9.99` per month before commission and refunds. For an annual subscriber, recognized monthly revenue for this margin is `$79 / 12` if using MRR-style recognition, or the prorated cash share if using cash recognition — pick one method (open decision) and keep it consistent.

**Source of truth.** Revenue for the numerator: RevenueCat (and Stripe if used), with refunds and, if reporting net, store commission from App Store Connect / Google Play Console. Cost: same sources as [Cost per scan](#10-cost-per-scan). Subscriber count: RevenueCat. Do not use AI-provider billing alone.

**Time window.** Calendar month is the primary window, because provider and store invoices usually close monthly. A daily figure may be shown only when that day's revenue and cost can both be allocated; otherwise the daily report should say **no data yet** for this metric and point at the in-progress month.

**Edge cases.** Refunds in the window reduce revenue (and can make margin negative). Trials generate cost if they scan, but no paid subscription revenue; exclude trial users from the subscriber denominator and, by default, exclude their scan cost from this metric (put that cost in a separate "pre-pay cost" note). Family Sharing scans add cost to the purchaser's margin; they do not add a subscriber. Restores do not change margin except through subsequent scans and any new charges. Free-tier scans from non-subscribers are excluded from this per-subscriber margin; they belong in cost per scan and in a separate "free-tier cost" view if needed.

---

## Benchmarks

Only the following published figures are cited here. They are industry reference points, not TenCheck targets and not TenCheck results. TenCheck has no measured conversion or retention yet.

Source: [RevenueCat, State of Subscription Apps 2026](https://www.revenuecat.com/state-of-subscription-apps) (dataset: 2025 performance across apps on RevenueCat; methodology and metric definitions are on that page).

1. **Hard paywalls convert 10.7%.** RevenueCat 2026 reports a **median 10.7% day-35 download-to-paid conversion** for apps with a hard paywall (share of *installs* that result in at least one paid subscription within 35 days of install). This is not the same cohort as TenCheck's free-to-paid metric, which denominates on users who hit the 3-scan paywall. Do not compare a paywall-hit conversion rate to 10.7% without also computing a download-to-paid D35 rate.

2. **Annual-plan 12-month retention is about 27–28%, not a published 27.5%.** A rounded "27.5% of annual subscribers remain at 12 months" is **not** a figure the 2026 report prints. The report's verified yearly (annual) 12-month retention medians are:
   - **28%** for yearly plans overall in the 2024 cohort (down from 31% in the 2023 cohort);
   - **27%** for hard-paywall yearly plans;
   - **28%** for freemium yearly plans.

   RevenueCat defines retention at the **subscription** level: a subscription is retained at 12 months if it has accumulated enough paid renewals to cover the elapsed time (one annual renewal for yearly plans).

No other benchmark numbers are included in this document.

---

## Open decisions

These must be chosen before a daily report can show real rates (as opposed to **no data yet**).

1. **Conversion window N.** How many days after the first 3-scan paywall hit count as a conversion? (Candidate: 35 days, to align with RevenueCat's D35 definition, while remembering the cohorts differ.)
2. **App analytics tool.** Which product analytics system is the source of truth for installs-open, active users, scans, and paywall-hit events? PostHog, Mixpanel, and Amplitude connectors exist in the catalog but are not installed; a first-party backend log is also an option.
3. **Gross vs Net MRR and margin.** Stay on Gross (list / billed, before store commission) or also publish Net after actual App Store / Play / Stripe fees? If Net, pull the fee from the developer agreement and invoices, never from an assumed rate.
4. **MAU window.** Keep trailing 28 days, or use 30 days / calendar month.
5. **Trials.** Will TenCheck add a store trial or intro price on top of the 3 free scans? If yes, trial events need their own counters.
6. **Web / Stripe billing.** Is Stripe a production payment path, or are all paid plans store IAP via RevenueCat?
7. **Qualifying "active" event.** Session start only, or any instrumented event including a scan?
8. **Infra allocation for cost per scan.** How to allocate monthly minimums, reserved capacity, and shared database cost to the day or to scans.
9. **Margin recognition.** MRR-style (`$79 / 12` per active annual subscriber per month) vs cash-in-the-window for `subscription_revenue`.
10. **Pre-release traffic.** Whether TestFlight / internal-track installs and scans are excluded from production reports (recommended: exclude).
