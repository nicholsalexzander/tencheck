# TenCheck 72-hour launch plan and first-week goals

**Date:** Friday, Nov 27, 2026, ~2:15 PM Eastern (America/Detroit)  
**Status:** Research and planning only. Nothing has been bought, signed up for, contacted, deployed, or published. Execution waits for Alex's go, and for the approvals in [Decision queue for Alex](#decision-queue-for-alex).  
**Working name:** TenCheck (unchecked; no domain has been bought).  
**Source of the pick:** `/workspace/x-video/plan.md`, section "Deep dig: final shortlist" (dated Friday, Nov 27, 2026, ~1:45 PM Eastern), TenCheck at line ~1423; decision at line ~1511.

Numbers in this plan appear only when they come from that file or from a cited public source, each with a source and a date. If a figure cannot be sourced, it is left out.

## How this plan follows the method

This follows the Grok Bot Galaxy method recorded at the top of `/workspace/x-video/plan.md` (section "What the video (and the quoted playbook) say to do"):

1. Define the company tightly, then work backwards from a 72-hour outcome.
2. One mission per bot; one owner per workstream; give an objective, not a micro checklist.
3. "Done" is a check (a PR, preview URL, file, or metric source), not an adjective.
4. Hard approval line: if it cannot be undone in a minute, it waits. Week one, external posts and outreach stay drafts.
5. If a number cannot show how it was obtained, leave it out.

The 72-hour bar in the video is a real company people would dogfood, with a path to dollars in the bank — not a public launch on day three. The shortlist already called the first build **web-or-preview first, no App Store submission** (`plan.md`, TenCheck 72-hour MVP). This plan keeps that constraint: a working **preview** of the iPhone and Android app, sandbox payments only, nothing live in production stores.

## Company, in one paragraph

TenCheck is an AI pre-grader for Pokémon and sports cards. A collector photographs the front and back, and in one session gets a predicted grade on the 1–10 scale (with sub-scores for centering, corners, edges, and surface), raw / "PSA 9" / "PSA 10" values, a Submit / Don't submit verdict after the grading fee, and a shareable 9:16 result card. The product is an iOS app, an Android app, and a companion website. The planned consumer price is 3 free scans, then $9.99/month or $79/year, with a later Pro tier at $24.99/month for batches and a submission planner (`plan.md`, TenCheck shortlist, Nov 27, 2026). A paid PSA submission concierge for collectors and Midwest card shops is Phase 2, not part of this 72 hours. The job to be done is money-saving: PSA Value grading is listed at $39.99 per card and about 90–100 business days, and a wrong submission is described as costing $40–80 (`plan.md`, citing https://gradingtimes.com/guides/psa-grading-prices; SI / CNBC market context below).

## 72-hour outcome

By the end of hour 72, Alex can open a **preview** build on an iPhone and on an Android phone and complete the path: capture front and back, see a grade prediction with sub-scores and confidence, see raw / 9 / 10 values, see a Submit / Don't submit verdict after fees, hit a 3-free-scan wall, walk a **sandbox-only** paywall, and export a share card. Supporting work is finished in files, not in the world: a starter accuracy test set and write-up, one week of draft social content, a lead list of collectors and Midwest card shops with no outreach, and metrics/support setup. No production deploy, no store submission, no live charges, no posts, no messages to anyone outside the team, no cards accepted for PSA submission.

## Standing objectives (one owner each)

These are the 72-hour missions. Day-by-day outcomes below are slices of the same missions, not a second checklist.

### TenCheck Engineer
**Objective:** Ship a working TenCheck **preview** of the iPhone and Android app (one codebase is fine) plus a companion web preview, covering photo capture, grade prediction, values (raw / 9 / 10), a 3-free-scan wall, a sandbox-only paywall, and a share card.  
**Done means:** A preview URL and/or install path (Expo dev build, internal TestFlight, or Play internal/closed track — not production) that Alex can use on an iPhone and an Android device; a PR merged to the TenCheck repo; a sandbox payment receipt (Stripe test mode and/or StoreKit / Play billing sandbox) checked into the repo or attached to the PR. Zero live charges. Zero production deploys. Zero App Store or Google Play production submissions.

### TenCheck Grading Lead
**Objective:** Build a starter accuracy test set and a written method for scoring predicted grades against known outcomes, using team-owned photos or other explicitly permitted sources (do not scrape PSA or contact collectors).  
**Done means:** A dated file in the repo (for example `grading/starter-set.md` plus the labeled images) that lists every card, the source of its photo and label, the predicted grade, the reference grade if one exists, and a short accuracy write-up with failure modes. No outreach.

### TenCheck Content
**Objective:** Produce one week of draft social content (reveal-video scripts, share-card examples, X/TikTok/caption drafts) and nothing published.  
**Done means:** A single draft pack in the repo (for example `content/week-1-drafts.md` plus assets). Zero posts, ads, or public uploads.

### TenCheck Growth
**Objective:** Compile a lead list of collectors and Midwest card shops from public sources only, ready for a later Phase 2 conversation, with no outreach.  
**Done means:** A dated file in the repo (for example `growth/lead-list.md` or `.csv`) with each row's source URL. Zero emails, DMs, calls, or form submissions to anyone outside the team.

### TenCheck Support & Metrics
**Objective:** Stand up the support path and the metrics source of truth for the preview, including a first-session "aha" funnel (scan → verdict → share card) and clear "this is not a PSA grade" disclaimer copy.  
**Done means:** A dated metrics/support doc in the repo (for example `ops/metrics-and-support.md`) naming the event log or dashboard that will be the source; events from a preview dogfood session visible in that source; drafted FAQ and disclaimer text in the same tree or PR.

---

## Day 1 — Capture works, and the rails are in the repo

**Day outcome:** Alex (or a teammate) can take a front and back photo in the preview on a phone and see it land in the backend. The repo, rubric, draft calendar, lead-list template, and event taxonomy exist as files. Nothing is public.

- **Engineer.** The preview app runs on iPhone and Android (a dev client or Expo Go is enough on Day 1) with front/back capture and upload to a preview backend (Vercel preview + Neon, or equivalent). Paywall screens exist but are wired only to sandbox, or stubbed. **Done means:** Preview or Expo link in a Day 1 PR; a sample front/back upload visible in the preview database or storage; no custom-domain production deploy.
- **Grading Lead.** Publish the scoring rubric and photo-quality gates. Centering is measured against PSA's published Gem Mint 10 tolerance of approximately 55/45 on the front and 75/25 on the reverse (PSA Grading Standards, https://www.psacard.com/gradingstandards, consulted Nov 27, 2026). Start collecting the starter set from team-owned or permitted photos, with a labeling template. **Done means:** `grading/rubric.md` (or equivalent) in the repo; a started inventory of test-set cards.
- **Content.** Lock a share-card visual system and voice, and outline the week's draft calendar around the formats already identified: "AI said 10. PSA said…" reveals, pack-opening overlays, and a weekly gem leaderboard (`plan.md`, TenCheck shortlist). **Done means:** Draft style frames and a calendar file in `content/`.
- **Growth.** Define the buyer (collectors, resellers, breakers, and Midwest / Grand Rapids-area shops — `plan.md`) and start the lead list from public shop sites, directories, and show listings only. **Done means:** Template plus first public-source rows in `growth/lead-list`.
- **Support & Metrics.** Write the event taxonomy (scan started, both sides accepted, grade returned, verdict shown, share card exported, paywall viewed, sandbox checkout completed, error) and a first-pass disclaimer. **Done means:** Taxonomy and disclaimer draft in `ops/`.

## Day 2 — The product path is real, and the files are full

**Day outcome:** The preview can produce a grade, values, a fee-aware verdict, a share card, and a 3-free-scan wall. The test set can be scored. The week's drafts and the lead list are substantially written. Still nothing public, and still no live payments.

- **Engineer.** Wire grade prediction (deterministic centering plus a vision model for corners, edges, and surface, with a confidence score), a price-by-grade lookup that uses only a **manual sample table** unless Alex has approved a licensed feed, the Submit / Don't submit verdict after a clearly sourced fee (start with the published PSA Value fee of $39.99 per card, https://gradingtimes.com/guides/psa-grading-prices, as cited in `plan.md` on Nov 27, 2026, and label the date/source in the UI), the 3-free-scan wall, share-card generation, and a sandbox paywall that can be started. Native iOS paywall work should use StoreKit sandbox, not a live Stripe checkout inside the iOS app (see Decision queue). **Done means:** A Day 2 PR in which one recorded scan on a device shows grade, values, verdict, and share card; a sandbox checkout can be initiated.
- **Grading Lead.** Finish labeling the starter set and run the first model pass. Write up misses, especially surface defects and back-edge whitening, which the shortlist already flags as hard to see from phone photos (`plan.md`, TenCheck biggest risks). **Done means:** Labeled set plus a first-pass results table in the repo.
- **Content.** Write the week's draft posts and scripts, using placeholder or preview-generated share cards, all labeled DRAFT. **Done means:** Draft pack filled in; still zero publishes.
- **Growth.** Complete the public-source lead list. Draft any later outreach in the repo only if useful; do not send it. **Done means:** Lead list file with source URLs on every row.
- **Support & Metrics.** Events from a preview scan appear in the named log. FAQ covers photo rejection, "is this a real PSA grade?", billing (sandbox), and how to request deletion (deletion itself is an Alex approval). **Done means:** A dogfood event trace and FAQ draft in `ops/`.

## Day 3 — Dogfood the preview; package decisions, do not launch

**Day outcome:** Alex completes the full path on an iPhone and on an Android device. The accuracy report, draft pack, lead list, and metrics/support source of truth are handed over. The decision queue is ready. The company is ready to dogfood. It is not publicly launched.

- **Engineer.** Stabilize the preview and prove the sandbox receipt. Hand Alex the install or preview links for both platforms, plus the companion web preview. Do not promote the preview hostname to a custom production domain. Do not submit to App Store or Google Play production. **Done means:** Day 3 PR or release note with the preview links, a sandbox receipt ID or screenshot, and a short known-issues list.
- **Grading Lead.** Deliver the accuracy write-up and a recommendation: show a single predicted grade, or a range plus confidence, given PSA's own note that graders may use eye appeal and may allow a small centering variance at their discretion (PSA Grading Standards, https://www.psacard.com/gradingstandards, consulted Nov 27, 2026). **Done means:** Dated `grading/accuracy-report.md` in the repo.
- **Content.** Package the week of drafts for Alex's approval queue. **Done means:** One folder or file Alex can review; still zero posts.
- **Growth.** Hand over the lead list and a short note on later shop-pilot fit. No contact. **Done means:** Final list file; a written statement that outreach count is zero.
- **Support & Metrics.** Freeze the source-of-truth doc: where numbers come from, how first-session completion will be measured, and the support path. RevenueCat's *State of Subscription Apps 2026* reports that 55% of 3-day-trial cancellations happen on day 0, so the "aha" has to land in the first session (https://www.revenuecat.com/state-of-subscription-apps, cited in `plan.md` on Nov 27, 2026). **Done means:** `ops/metrics-and-support.md` names the metric source and includes a first-session funnel definition; a Day 3 dogfood trace is attached.

---

## Decision queue for Alex

Nothing in this list has been done. Recommended answers are recommendations only.

### 1. Enroll in the Apple Developer Program ($99/year)
- **What:** Alex enrolls (individual or organization) so TenCheck can later use TestFlight and, only after a separate approval, submit to the App Store.
- **Why now:** A free Apple developer account can load a build onto Alex's own iPhone via Xcode, but TestFlight and App Store distribution require Program membership. Official fee: **$99 USD per membership year** (prices may vary by region). Sources, checked Nov 27, 2026: https://developer.apple.com/programs/ and https://developer.apple.com/programs/enroll/. Organization enrollment also needs a legal entity and a D-U-N-S number (same enroll page). Apple's stated review goal is at least 50% of submissions in under 24 hours and 90% in under 48 hours (https://developer.apple.com/distribute/app-review/, checked Nov 27, 2026). Apple also said that over a prior 12-week stretch it averaged 1.5 days, with 90% reviewed within 48 hours (Apple statement reported by Business Insider, Mar 29, 2026, https://www.businessinsider.com/developers-warn-flood-of-vibe-coded-apps-could-slow-apple-approvals-2026-3, and AppleInsider, Apr 5, 2026, https://appleinsider.com/articles/26/04/05/vibe-coding-significantly-boosted-app-store-review-submissions-in-2025). First-time apps can still take longer; enrollment itself is a separate wait.
- **Cost:** $99/year (official pages above).
- **Recommended answer:** **Yes, enroll now** if Alex wants TestFlight this week or an App Store path soon. **Do not submit the app for App Store review in these 72 hours.** The 72-hour deliverable is a preview. If the only goal is Alex dogfooding on his own iPhone, enrollment can wait and Day 1–3 can use a local/dev install.

### 2. Pay the Google Play developer registration fee ($25 one-time)
- **What:** Create a Play Console developer account so Android builds can later go to internal/closed testing and, only after a separate approval, to production.
- **Why now:** Official fee: **US$25 one-time** registration (https://support.google.com/googleplay/android-developer/answer/6112435, checked Nov 27, 2026). Google says processing can take a few hours or up to seven days, or longer in exceptional cases, and recommends at least a week of buffer before a required go-live (https://support.google.com/googleplay/android-developer/answer/9859654, checked Nov 27, 2026). **Personal accounts created after November 13, 2023 must run a closed test with at least 12 testers opted in continuously for the preceding 14 days before they can apply for production access** (https://support.google.com/googleplay/android-developer/answer/14151465, checked Nov 27, 2026). That clock cannot finish in 72 hours. An organization account may avoid that specific personal-account rule, but identity verification still applies.
- **Cost:** $25 one-time (official page above). Prepaid cards are not accepted.
- **Recommended answer:** **Yes, enroll now** so a closed test can start in week one and the 14-day clock can run if this is a personal account. **Do not submit for production in these 72 hours.** If Alex only wants a side-loaded or Expo dev preview on one Android phone, enrollment can wait.

### 3. Buy a domain for the working name
- **What:** After a domain check, lock a brand and, if Alex approves the specific name, registrar, and amount, buy the domain. "TenCheck" is a working name and has not been checked or bought (`plan.md`, Nov 27, 2026).
- **Why now:** A custom domain is not required for a Vercel or app preview hostname. It is required before a public production site and before Apple organization enrollment that depends on a real company website (https://developer.apple.com/programs/enroll/, checked Nov 27, 2026).
- **Cost:** Depends on the name and registrar. A typical .com registration at Namecheap is **$15.98/year plus the ICANN fee** after the Nov 1, 2026 price change (Namecheap KB, updated Oct 15, 2026: https://www.namecheap.com/support/knowledgebase/article.aspx/10840/2201/com-price-change-november-1-2026). Do not spend until the exact domain and checkout total are shown to Alex.
- **Recommended answer:** **Yes to a domain check now. No to buying until Alex picks the name and approves the exact checkout.** Use a preview hostname for the 72-hour build.

### 4. Paid pricing-data feed (and any commercial license)
- **What:** A licensed source for raw / 9 / 10 values shown to users. The shortlist already flags a paid price API as a purchase that needs approval (`plan.md`).
- **Why now:** The preview must show the values UI, but live market data in a customer-facing app is a licensing issue, not just a subscription. PriceCharting's Legendary plan is **$49/month** and includes API and CSV access (https://www.pricecharting.com/pricecharting-pro, checked Nov 27, 2026). That data is licensed for **internal use only**; displaying it in an application used by others requires a commercial license and express written permission, and the commercial price is not published (https://www.pricecharting.com/api-documentation and https://www.pricecharting.com/page/terms-of-service, checked Nov 27, 2026). Contacting them is itself an external contact and needs approval. Other listed consumer API starting prices, from a Nov 9, 2026 comparison by Pokemon Price Tracker: Pokemon Price Tracker $9.99/month, PkmnPrices $14.99/month, JustTCG $19/month, Scrydex $29/month (https://www.pokemonpricetracker.com/api-comparison). Those pages must still be checked for commercial-use rights before any purchase.
- **Cost:** Public starting points above; commercial-license cost for PriceCharting is unknown until they quote it.
- **Recommended answer:** **No paid feed and no vendor contact in these 72 hours.** Use a small, clearly labeled **manual sample price table** (or "illustrative, not live market") so the UI works. Approve a commercially licensed source before any public deploy that shows real values.

### 5. Live payments (Stripe live mode, or live App Store / Play billing)
- **What:** Turning on real charges at $9.99/month or $79/year (and later Pro at $24.99/month).
- **Why now:** The 72-hour path needs a paywall, but not live money. For a production iOS app, Apple requires In-App Purchase to unlock subscriptions or premium features inside the app; you may not use your own checkout to unlock that functionality (App Store Review Guidelines 3.1.1, last updated Oct 16, 2026, https://developer.apple.com/app-store/review/guidelines/). Multiplatform apps may honor a subscription bought on the website, but the same items must also be available as in-app purchases inside the iOS app (Guideline 3.1.3(b), same page). Stripe test mode is appropriate for the companion website preview; StoreKit / Play billing sandbox is appropriate inside the native preview.
- **Cost:** No additional enrollment fee for Stripe test mode. Live charges would also incur store commissions; those rates are not restated here.
- **Recommended answer:** **No live payments.** Sandbox only, including through the first week unless Alex later approves a specific live switch. Design the paywall so store IAP can be added before any store submission.

### 6. App Store and Google Play production submission
- **What:** Submitting TenCheck for public listing.
- **Why now:** Review and, on a new personal Play account, the 12-tester / 14-day closed test, cannot be treated as a 72-hour deliverable (sources in items 1 and 2). Submitting a preview-quality build also burns a first impression with reviewers.
- **Cost:** Covered by the developer account fees above, plus later review time (not a cash fee).
- **Recommended answer:** **No.** Keep builds on preview / internal / closed tracks. Revisit after dogfood, the accuracy write-up, licensed pricing (if values stay in the public app), and disclaimer language are in place.

### 7. Production deploys (custom domain, production Vercel, public hostname)
- **What:** Promoting the preview to a production URL or attaching a bought domain.
- **Why now:** A public URL is a publish. The method's rule is that anything that cannot be undone in a minute waits. The shortlist also requires approval before a public deploy (`plan.md`, line ~1518).
- **Cost:** Hosting cost depends on usage; no figure is stated here because no production traffic has been measured.
- **Recommended answer:** **No production deploy in these 72 hours.** Vercel (or equivalent) preview URLs only.

### 8. Publishing posts or running ads
- **What:** Posting any TenCheck content on X, TikTok, Instagram, YouTube, Reddit, Discord, or elsewhere, or buying ads.
- **Why now:** The method says week one is drafts only. The shortlist requires approval before posting.
- **Cost:** Organic posts have no media buy; ad spend is unknown because none is proposed.
- **Recommended answer:** **No.** Content delivers a draft pack only. Alex approves each post, or a later batch, before anything goes out.

### 9. Contacting anyone outside the team
- **What:** Email, DM, call, or form to shops, collectors, data vendors, PSA / Collectors, press, or anyone else.
- **Why now:** Growth's 72-hour job is a list, not a conversation. Vendor license talks and shop pilots are real later steps, but they are external contacts.
- **Cost:** None if no outreach is sent.
- **Recommended answer:** **No contact in these 72 hours.** Revisit after the lead list and accuracy write-up exist, with a specific message for Alex to approve.

### 10. Accepting cards for PSA submission (Phase 2 concierge)
- **What:** Taking physical cards from collectors or shops to batch-submit to PSA for a fee.
- **Why now:** This is the planned B2B / concierge upsell (`plan.md`), but it implies shipping, insurance, a PSA account, and custody of other people's property. It is not a 72-hour product.
- **Cost:** Unknown; PSA service fees would be in addition to any TenCheck fee. No concierge price has been approved.
- **Recommended answer:** **No.** Do not advertise or accept submissions until Alex explicitly approves a Phase 2 plan.

### 11. Using PSA / Collectors marks in the product and marketing
- **What:** How the app, share cards, and drafts refer to "PSA," predicted "PSA grades," and related marks. Collectors' trademark policy says the guidelines are not a license, and that use of Collectors Marks requires a signed written license. It prohibits use that could confuse consumers or imply endorsement or a false association, and it prohibits registering domains or handles that include a Collectors Mark (https://app.collectors.com/trademarkpolicy, checked Nov 27, 2026).
- **Why now:** The share card and every draft will mention the 1–10 scale and comparable 9 / 10 values. Getting this wrong is harder to unwind after a public post than after a repo draft. This is not legal advice; counsel should review before a public launch.
- **Cost:** Unknown if a license is ever sought.
- **Recommended answer:** **For the preview and drafts only:** use descriptive, non-affiliative language (for example, a predicted grade on the widely used 1–10 scale, and comparable values often associated with 9 and 10 grades), with a visible "TenCheck is not affiliated with PSA or Collectors; this is not a PSA grade" disclaimer. **No PSA logos, no official-looking slabs as branding, no domain or handle that includes "PSA."** Do not contact Collectors in these 72 hours. Have counsel review before any public launch.

### 12. Deleting data, accounts, or repo history
- **What:** Any deletion of user data, test-set images, or production-like records, if those later exist.
- **Why now:** The method treats delete as an approval item. Support copy may describe how a person can request deletion; carrying it out still waits.
- **Cost:** None.
- **Recommended answer:** **No deletions without a specific Alex approval.** Keep preview data in the project account and document the request path only.

---

## Top risks and blockers

1. **Grade accuracy from phone photos.** This is the product risk the shortlist put first. Surface defects and back-edge whitening are hard to see; a bad verdict can cost a user the $40–80 wrong-submission range cited in `plan.md`. Mitigation in these 72 hours: strict photo-quality gates, confidence or a range rather than fake certainty, a starter test set, and a disclaimer that this is not a PSA grade. PSA also states that eye appeal can affect a judgment call near centering limits (https://www.psacard.com/gradingstandards, consulted Nov 27, 2026), so even a perfect border measurement will not fully predict a returned grade.

2. **Pricing-data licensing.** Showing live raw / 9 / 10 values in a customer-facing app requires rights, not just an API key. PriceCharting's public API subscription is internal-use unless a commercial license is granted (sources in Decision 4). Launching on unlicensed data is a legal and takedown risk. Mitigation: sample table in the preview; no public live prices until Alex approves a licensed source.

3. **Store review and Play testing timelines.** Apple often reviews within about two days, but that is not a guarantee, and Program enrollment is a prior step. A new personal Play account cannot apply for production until 12 testers have been opted in continuously for 14 days (sources in Decisions 1–2). Mitigation: treat store listings as a post-72-hour track; start closed testing in week one only if enrollment is approved; ship the 72-hour outcome as a preview.

4. **PSA / Collectors trademark and false-association risk.** Collectors requires a written license for its marks and reserves enforcement, including cease-and-desist letters (https://app.collectors.com/trademarkpolicy, checked Nov 27, 2026). "Predicted PSA grade" on a share card can read like an official product. Mitigation: Decision 11 language and counsel before publish.

5. **Price war with free or $5 clones.** The shortlist counts 12+ tools (PreGradeCards, CardGrade.io, TCGrader, SnapGrade, and others), many at $5/month or free, and notes that CollX and Ludex dominate pricing and collection tracking, not pre-grading (`plan.md`, citing https://pregradecards.com/blog/best-ai-card-grading-apps-compared-2026). TenCheck's intended edge is the verified AI-vs-PSA log, which needs returned certs over time and will not be dense in week one. Mitigation: sell the Submit / Don't submit money job and the share card, not "another grade slider"; do not race to $5 in the first week.

6. **A cooling Pokémon market, and AI-app retention.** The shortlist lists a cooling market as a top risk. Separately, TechCrunch, citing RevenueCat, puts 12-month retention at 21.1% for AI apps versus 30.7% for non-AI apps (https://techcrunch.com/2026/03/10/ai-powered-apps-struggle-with-long-term-retention-new-report-shows/, cited in `plan.md` on Nov 27, 2026). Mitigation: retention hooks already named in the shortlist (new sets, collection tracking, batch planning, AI-vs-PSA history) are a first-week design concern, not a 72-hour build-out.

7. **Name and domain are unchecked.** Shipping preview hostnames under "TenCheck" is fine internally. Buying or publicly launching under it waits on a real availability and trademark check.

8. **Native IAP vs Stripe.** A website can use Stripe. A production iOS app that unlocks scans via a subscription must use In-App Purchase (Guideline 3.1.1, Oct 16, 2026). Wiring only Stripe into the iPhone app is a future rejection. Mitigation: sandbox IAP path in the native preview; Stripe test on the companion site.

---

## First-week goals (measurable)

These start after the 72-hour preview is in Alex's hands. They are operational, not the 90-day user or MRR targets in `plan.md` (those are out of scope for week one, and remain planning figures, not forecasts we have measured).

1. **Dogfood the full path on both platforms.** Alex completes at least one end-to-end scan on an iPhone and at least one on an Android device: front and back capture, predicted grade with sub-scores, raw / 9 / 10 values, Submit / Don't submit verdict, share card, and a sandbox paywall walk. **Proof:** screen recordings or device logs stored in the repo, plus the preview links used.

2. **Starter accuracy report is filed.** The test set is labeled, scored, and written up with sources for every card and a clear statement of what the model missed. There is no pre-set accuracy percentage in this plan, because we do not yet have a measured baseline. **Proof:** `grading/accuracy-report.md` (or equivalent) dated in the repo.

3. **Sandbox billing is proven; live billing stays off.** A test-mode or sandbox receipt exists. Live customer charges remain at zero. **Proof:** receipt ID or screenshot in the repo; Stripe live mode and store production billing left off.

4. **One week of social drafts is ready; public posting stays at zero.** The draft pack is complete enough for Alex to approve or reject individual posts. **Proof:** `content/week-1-drafts` in the repo; no TenCheck posts published.

5. **Lead list delivered, and (only if Decision 2 is yes) the Play closed-test clock is started.** The lead list is complete with source URLs and outreach count remains zero. If Alex approved Play enrollment, a closed test is opened so the 14-day / 12-tester requirement can begin — that clock will not finish in week one, but starting it is the time-sensitive step (https://support.google.com/googleplay/android-developer/answer/14151465, checked Nov 27, 2026). **Proof:** `growth/lead-list` file; Play Console closed-test enrollment record if applicable; written outreach count of zero.

---

## Source list

Consulted Nov 27, 2026 unless a source carries its own date.

| Claim | Source |
|---|---|
| TenCheck product, price, 72-hour MVP shape, comps, risks, $40–80 wrong-submission range, 90-day planning figures (not used as week-one targets) | `/workspace/x-video/plan.md`, "Deep dig: final shortlist," Nov 27, 2026, ~1:45 PM Eastern |
| Method (objectives, one owner, approval line, week-one drafts, sourced numbers) | `/workspace/x-video/plan.md`, opening method section |
| Claim-check context only (Galaxy VODs; no TenCheck numbers) | `/workspace/x-video/claim-check.md`, Nov 27, 2026. Day 1/2/3 folders were empty. |
| >26M cards graded in 2025; PSA 19.26M; Pokémon >16.1M | `plan.md`, citing https://www.si.com/collectibles/over-26-million-cards-graded-in-2025-how-the-market-exploded |
| TCG is 50% of PSA's business | `plan.md`, citing CNBC, Nov 6, 2026, https://www.cnbc.com/2026/11/06/card-pokemon-grading-psa-collectors-price.html |
| PSA Value $39.99; ~90–100 business days | `plan.md`, citing https://gradingtimes.com/guides/psa-grading-prices |
| 55% of 3-day-trial cancellations on day 0; hard paywall 10.7% vs freemium 2.1% | RevenueCat *State of Subscription Apps 2026*, https://www.revenuecat.com/state-of-subscription-apps, cited in `plan.md` |
| 12-month retention 21.1% AI vs 30.7% non-AI | TechCrunch, Mar 10, 2026, https://techcrunch.com/2026/03/10/ai-powered-apps-struggle-with-long-term-retention-new-report-shows/, cited in `plan.md` |
| Apple Developer Program $99/year | https://developer.apple.com/programs/ and https://developer.apple.com/programs/enroll/, checked Nov 27, 2026 |
| Apple review goal: 50% <24h, 90% <48h | https://developer.apple.com/distribute/app-review/, checked Nov 27, 2026 |
| Apple average 1.5 days / 90% in 48 hours (company statement) | Business Insider, Mar 29, 2026; AppleInsider, Apr 5, 2026 (URLs in Decision 1) |
| App Store Guidelines 3.1.1 and 3.1.3(b); last updated Oct 16, 2026 | https://developer.apple.com/app-store/review/guidelines/ |
| Google Play registration $25 one-time | https://support.google.com/googleplay/android-developer/answer/6112435, checked Nov 27, 2026 |
| Play review: a few hours to 7 days; week of buffer | https://support.google.com/googleplay/android-developer/answer/9859654, checked Nov 27, 2026 |
| Personal Play accounts: 12 testers, 14 continuous days | https://support.google.com/googleplay/android-developer/answer/14151465, checked Nov 27, 2026 |
| Namecheap .com registration $15.98/year + ICANN fee (from Nov 1, 2026) | https://www.namecheap.com/support/knowledgebase/article.aspx/10840/2201/com-price-change-november-1-2026, updated Oct 15, 2026 |
| PriceCharting Legendary $49/month | https://www.pricecharting.com/pricecharting-pro, checked Nov 27, 2026 |
| PriceCharting API / CSV is internal-use; commercial license required to show data in an app | https://www.pricecharting.com/api-documentation and https://www.pricecharting.com/page/terms-of-service, checked Nov 27, 2026 |
| Other card-price API starting prices | https://www.pokemonpricetracker.com/api-comparison, last checked by that page Nov 9, 2026 |
| PSA 10 centering ~55/45 front, 75/25 back; eye-appeal discretion | https://www.psacard.com/gradingstandards, consulted Nov 27, 2026 |
| Collectors / PSA trademark policy | https://app.collectors.com/trademarkpolicy, checked Nov 27, 2026 |
