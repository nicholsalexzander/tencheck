# TenCheck grader fees and grade scales

Checked: **2026-11-28** (America/Detroit). Official sources only: [psacard.com](https://www.psacard.com), [cgccards.com](https://www.cgccards.com), [gosgc.com](https://gosgc.com), and their official help or FAQ pages. Third-party blogs were used only to locate official URLs, never as the source of a number. If a page blocked this check or a figure was not visible in the official text, the row is marked **UNVERIFIED** with the reason. Do not treat an UNVERIFIED row as a live price.

Machine-readable companion: [`grader-fees.json`](grader-fees.json). Prices are listed service fees only. Shipping, insurance, supplies, upcharges, and membership discounts are called out in notes and are not baked into `price_usd` unless the official page states otherwise.

Recheck vs [`../price-sources.md`](../price-sources.md) (filed 2026-11-27): PSA **Value**, **Standard**, and **Priority** prices, maximum insured values, and turnaround windows on the official pricing page were unchanged on 2026-11-28. Higher-tier **names** and some max values / turnarounds were still not visible in the extracted official pricing-page text, same as the 11/27 memo.

---

## PSA (Professional Sports Authenticator)

### Trading-card submission tiers

Official pricing page: https://www.psacard.com/services/grading-prices (same figures also appear at https://www.psacard.com/services). Official names for the three lowest tiers, and the “as of October 29, 2026” turnaround policy, are taken from https://www.psacard.com/info/submission-updates. The pricing page covers “vintage, modern or TCG.” No separate published TCG vs sports price list was found on these official pages. Turnaround times are estimated **business days** and are **not guaranteed**.

| Tier | Price (USD) | Max declared / insured value (USD) | Turnaround | Verified | Source |
| --- | ---: | ---: | --- | --- | --- |
| Value | 39.99 | 500 | 90–100 business days | yes | [pricing](https://www.psacard.com/services/grading-prices), [submission updates](https://www.psacard.com/info/submission-updates) |
| Standard | 59.99 | 1,000 | 70–80 business days | yes | same |
| Priority | 79.99 | 1,500 | 50–60 business days | yes | same |
| UNVERIFIED name ($199) | 199 | 2,500 | 20–30 business days | **partial** — price, max, and turnaround were on the official pricing page; the service-level **name** was not visible in the extracted official text (likely client-rendered). Submission-updates refers to “Express and higher” without listing a price. | [pricing](https://www.psacard.com/services/grading-prices) |
| UNVERIFIED name ($349) | 349 | 5,000 | **UNVERIFIED** (turnaround not visible in extracted official text) | **partial** — price and max were on the official pricing page; name and turnaround were not | same |
| UNVERIFIED name ($599) | 599 | **UNVERIFIED** | **UNVERIFIED** | **partial** — price only | same |
| UNVERIFIED name ($999) | 999 | **UNVERIFIED** | **UNVERIFIED** | **partial** — price only | same |
| UNVERIFIED name ($1,999) | 1,999 | **UNVERIFIED** | **UNVERIFIED** | **partial** — price only | same |
| UNVERIFIED name ($2,999) | 2,999 | **UNVERIFIED** | **UNVERIFIED** | **partial** — price only | same |
| UNVERIFIED name ($4,999) | 4,999 | **UNVERIFIED** | **UNVERIFIED** | **partial** — price only | same |
| Premium 10 | 9,999+ | 250,001 or higher. Official footnote: +$399 per $10,000 of declared value over $350,000 (example given: $425,000 → $13,191) | **UNVERIFIED** (turnaround not visible in extracted official text) | **partial** — name, base price, max, and overage formula were in the official pricing-page footnote; turnaround was not | same |

**Value Bulk** remains **paused**, including TCG, per the official submission-updates page (checked 2026-11-28). Do not offer a Value Bulk price in the app.

Shipping, insurance, and supplies are extra and were **UNVERIFIED** as exact add-on amounts on this check (not extracted as a complete official add-on table).

### Membership and account

- A Collectors Club membership is **not required** to submit a few items. Official FAQ: non-members may submit a few items by filling out a submission form via the Online Submission Center. Source: https://www.psacard.com/support/faq (2026-11-28).
- Collectors Club is required for Value Bulk (currently paused) and member specials. Published Club prices on https://www.psacard.com/join (2026-11-28): **$149** and **$199** per year (two published Club options). The join page mentions bulk “starting at $24.99/card,” but official submission-updates still lists Value Bulk as paused, so that bulk rate is **not** a current live submit price.
- An Online Submission Center account/login is how non-members submit; the FAQ wording does not spell out a separately priced “free account” SKU.

### Grade scale

Source for PSA 10 and related policy: https://www.psacard.com/gradingstandards (2026-11-28). The live standards page is carousel / JavaScript heavy; **only the GEM-MT PSA 10 definition was fully visible** in the extracted official text on this check.

| Grade | Official label / notes | Verified | Source |
| --- | --- | --- | --- |
| 10 | GEM-MT. Virtually perfect. Centering not to exceed approximately **55/45** front and **75/25** reverse. A slight printing imperfection may be allowed. Eye-appeal discretion is part of the official standards text. | yes (PSA 10 paragraph) | [grading standards](https://www.psacard.com/gradingstandards) |
| 9, 8, 7, 6, 5, 4, 3, 2, 1 and their half grades | Full official definitions and centering tolerances for grades 1–9 | **UNVERIFIED** | Official page https://www.psacard.com/gradingstandards exists and almost certainly contains these rows in a carousel that did not yield extractable text on 2026-11-28. They are **not** restated here. Recheck that URL in a full browser render before using any 1–9 tolerance in production. |
| Half grades | Official since 2008-02-01. Halves exist within the 1–10 scale **except there is no PSA 9.5**. A half-point is the **high end** of the grade, not the midpoint. Cards usually need centering **5–10 percentage points better** than the listed tolerance for that whole grade, and must be unqualified before a half-point is applied. Packs and tickets are not on the half-point system; pins and coins have no half-points. | yes (policy article; this is not a substitute for the 1–9 tolerance table) | [Introducing PSA Half-Grades](https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards) (published 2008-01-16, effective 2008-02-01; still the official announcement, rechecked 2026-11-28) |

Qualifiers (for example MK) and no-grade codes N1–N9 are described on the official standards page. **PSA does not offer standard numeric subgrades** on the current official standards page. “Grader Notes” are a separate, higher-fee offering and are not a subgrade scale.

Numeric steps used in the eval harness: 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, **10** (no 9.5).

---

## CGC Cards

### Trading-card submission tiers

Official fees: https://www.cgccards.com/submit/services-fees/cgc-grading/ (same content at https://www.cgccards.com/submit/services-fees/cgc/). These are **US direct submissions**. Times are **working days** and are **not guaranteed**. “Fees above apply only to direct submissions to CGC by Collector members.” CGC may uptier a submission if fair market value is understated; see the official Declared Value Policy: https://www.cgccards.com/submit/declared-value-policy/.

No separate TCG vs sports **price** was published on the standard card tiers. (The **grade-scale wording** does differ for some grades; see the scale section.)

| Tier | Price (USD) | Max declared value (USD) | Turnaround | Notes | Verified | Source |
| --- | ---: | ---: | --- | --- | --- | --- |
| Bulk | 17 | 500 | 150 working days | 25-card minimum; mix of types/games allowed | yes | [CGC grading fees](https://www.cgccards.com/submit/services-fees/cgc-grading/) |
| Economy | 20 | 1,000 | 90 working days | | yes | same |
| Standard | 55 | 3,000 | 10 working days | | yes | same |
| Express | 100 | 10,000 | 5 working days | | yes | same |
| WalkThrough | 300 | 100,000 | 2 working days | | yes | same |
| Unlimited Value | 300 + 1% of FMV | Unlimited | 2 working days | `price_usd` in JSON is the $300 base; the 1% FMV add-on is in `notes` | yes | same |
| Jumbo | 20 | Unlimited | 120 working days | Oversized cards, not the standard-size trading-card path | yes | same |

Also published on the same official page, not raw-card grading tiers: Pedigree is the selected tier **+$5**; CrossOver is according to tier; ReHolder is **$10**, unlimited value, 20 working days. TCG / sports / non-sports **coin** grading is listed at $20 / unlimited / 120 working days (not a paper trading-card tier).

On-site show pricing (for example a CGC show schedule) is **not** regular US direct-submission pricing and is not used here.

### Membership and account

- A **free CGC account** is required to submit. How to submit: https://www.cgccards.com/submit/how-to-submit/ (2026-11-28). Paid memberships “start at $39/year” on that page.
- Official join page https://www.cgccards.com/join/ (2026-11-28): **Free $0** (full CGC / CGC x JSA submit privileges); **Associate $39** (10% off grading); **Premium $159** (10% off + $150 credit); **Elite $329** (20% off + $150 credit + drop-off/pick-up). The fees page restates Associate and Premium save **10%**, Elite **20%**.
- A 2023 merger article said memberships “start at $25/year.” That figure is **outdated** versus the current official join and how-to-submit pages ($39). Use the 2026-11-28 join-page prices.

### Grade scale

Official scale: https://www.cgccards.com/card-grading/grading-scale/ (full official text extracted 2026-11-28). Half grades are official from Poor 1 through Pristine 10, including **Mint+ 9.5**. Autograph grades are 5–10 with **no halves**. A separate telephone-card scale exists for unused Chinese generic magnetic cards only and is not used as the trading-card table.

| Grade | Official label | Distinguishing official points (abridged; see the source page for full wording) | Verified |
| ---: | --- | --- | --- |
| 10 | **Pristine 10** | Virtually flawless to the naked eye; **50/50 centering**; flawless color and registration; special Pristine 10 label. The page intro also requires the card to be flawless under **10-times magnification**. | yes |
| 10 | **Gem Mint 10** | Overall a 10, but **one criterion fails Pristine**. Corners perfect to the naked eye and Mint+ at 10x. No print spots; perfect gloss. Centering not to exceed approximately **55/45**, reverse **75/25**. | yes |
| 9.5 | Mint+ | Premium eye appeal for a Mint card. | yes |
| 9 | Mint | Four sharp corners, minor wear. **TCG:** a few minor manufacturing or handling defects. **Sports / non-sports:** centering **60/40** front, **90/10** back. | yes |
| 8.5 | Near Mint/Mint+ | | yes |
| 8 | Near Mint/Mint | Sports / non-sports centering **65/35** (see official page). | yes |
| 7.5 | Near Mint+ | 65/35 allowed (see official page). | yes |
| 7 | Near Mint | 70/30 or better (see official page). | yes |
| 6.5 | Excellent/Near Mint+ | | yes |
| 6 | Excellent/Near Mint | No worse than 75/25 (see official page). | yes |
| 5.5 | Excellent+ | | yes |
| 5 | Excellent | | yes |
| 4.5 | Very Good/Excellent+ | 85/15 (see official page). | yes |
| 4 | Very Good/Excellent | | yes |
| 3.5 | Very Good+ | May have 90/10 (see official page). | yes |
| 3 | Very Good | | yes |
| 2.5 | Good+ | | yes |
| 2 | Good | | yes |
| 1.5 | Fair | | yes |
| 1 | Poor | | yes |

Designations (not numeric grades): Authentic (AU), Authentic Altered (AA), Authentic ART.

**Perfect 10:** retired. Cards that already have a Perfect 10 retain that status. Legacy mapping from the official scale page: CGC/CSG **Gem Mint 9.5** → CGC Cards **Gem Mint 10**. Source: the scale page above, and the 2023 merger article https://www.cgccards.com/news/article/11754/cgc-cards-merger/ (rechecked 2026-11-28).

**Subgrades:** no longer offered. The 2023 merger article states that sub-grades are no longer offered and that Perfect 10 is no longer assigned. The current official scale page does not list a subgrade product.

Numeric steps: 1, 1.5, …, 9, **9.5**, 10. A numeric 10 is ambiguous until `grade_label` distinguishes Pristine 10 from Gem Mint 10.

---

## SGC (Sportscard Guaranty)

**All SGC fees, max declared values, turnarounds, TCG vs sports differences, membership or account rules, grade-scale definitions (including Pristine 10 / Gold Label 10 vs Gem Mint 10), half-grade policy, centering tolerances, and subgrade offerings are UNVERIFIED as of 2026-11-28.**

Reason: official pages could not be read. https://gosgc.com/card-grading/services-pricing returned HTTP 500 (WebFetch) or HTTP 403 Cloudflare (direct fetch). The gosgc.com homepage also returned 500. Other probed official paths returned 403. No official SGC number is restated here, and third-party blogs or search snippets were **not** used as sources.

Recheck, in a full browser session, at least:

- https://gosgc.com/card-grading/services-pricing
- https://gosgc.com/ (follow official grading, services, help, or FAQ links from there)

Until that recheck succeeds, the app must not display an SGC fee, turnaround, or scale definition as a verified number. Show SGC as **unvalidated / UNVERIFIED**, and do not use it in a submit-or-don’t verdict that depends on a fee.

---

## Disclaimer (app copy)

> Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.

TenCheck estimates are not a PSA, CGC, or SGC grade and do not replace an official submission.
