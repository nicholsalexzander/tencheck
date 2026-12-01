# TenCheck Labeled Test-Set Plan (Draft)

**Status:** Draft for Grading Lead review.  
**Date of this draft / terms check:** 2026-11-27  
**Purpose:** Define how TenCheck can build a labeled set of *card photos + real PSA grades* from sources that are public and legally usable, and how to evaluate the model honestly.

**Hard limits observed in this research:** no accounts were created, nothing was paid for, no one was contacted, and no site whose terms forbid automated collection was scraped. Public terms of service, help pages, dataset cards, and robots.txt files were read. Where a terms page could not be retrieved, that fact is marked **unverified**.

---

## 1. The core problem (read this first)

TenCheck's product risk is accuracy on **raw phone photos of ungraded cards**. Almost every abundant public image of a “PSA 10” (or any other grade) is a photo of a card **already in a PSA slab**:

- The slab hides or changes the look of edges and corners (beveled holder, label, inner well, glare from the plastic).
- Lighting, background, and sharpness are usually marketplace or studio shots, not a user's bedroom overhead light.
- Surface defects can be masked or invented by holder scratches and reflections.
- Centering is still partly visible, but perspective and the inner plastic ridge throw measurements off.
- These images therefore are the **wrong domain** for the claim “we can pre-grade your phone photo.”

A test set built only from slab photos can make a model look accurate on slabs and still fail on the photos TenCheck actually receives. **Any published accuracy number must say which domain it was measured on.** Slab-domain accuracy must never be reported as phone-photo pre-grade accuracy.

Honest ways around the gap (all of these are legally cleaner than scraping third-party sites):

1. **First-party gold standard (recommended core).** Alex photographs his own cards *before* they are submitted to PSA (front, back, optional tilts; out of sleeve; phone, real conditions). When the cards return, the cert number and official grade become the label. This is the only setup that matches both the legal posture and the product domain.
2. **User opt-in after PSA returns.** A user who already used TenCheck (or agrees to) can later submit the PSA cert / grade and keep the original raw photos on file, under a written license that allows evaluation and model improvement. Participation is optional, informed, and revocable as counsel advises. Do not scrape users' later eBay listings to “fill in” grades.
3. **A small, clearly separated slab holdout (optional, only if lawfully obtained).** If TenCheck later has a license to use specific slab images, keep them in a *separate* split named `domain=slab`. Use them to study transfer, not to quote headline pre-grade accuracy.
4. **Do not** treat synthetic “phone-ification” of slab photos (added blur, JPEG, random perspective) as a substitute for real raw labels. It can be an ablation, never the official test set.

Until (1) or (2) exists at meaningful size, TenCheck should not publish a single accuracy percentage for phone-photo PSA prediction.

---

## 2. What a usable label looks like

A test-set item is usable for headline metrics only if it has:

- At least a **front and back raw photo** of the card **before encapsulation** (phone or equivalent uncontrolled capture). Tilt/detail frames are desirable.
- A **real PSA overall grade** (and qualifier, if any), not a guess, not a “what we think PSA would do,” not a BGS/CGC grade relabeled as PSA.
- A way to verify the grade (typically the cert number, checked later by the card's owner or by a permitted official channel — not by bulk scraping the cert database).
- A recorded license / consent note that covers TenCheck's evaluation (and training, if that is in scope).

Items that fail this bar may be kept in auxiliary buckets (`domain=slab`, `label=expected_not_actual`, `license=unclear`) but must be excluded from published pre-grade accuracy.

---

## 3. Source-by-source review

Verdicts: **OK** = clearly usable under the terms we read, for the purpose described. **Gray** = possible only with a license, an official API approval, a dataset-by-dataset rights check, or other conditions that are not in place today. **Forbidden** = the terms we read do not allow the automated collection or reuse that a test set would require; do not do it.

`robots.txt` is not a copyright license and does not override a terms-of-service ban on scraping. A relatively open robots.txt does not make harvesting lawful.

### 3.1 PSA Cert Verification lookup

**URL:** https://www.psacard.com/cert  
**What it provides:** Lookup by certification number. Official purpose is confirming data about a particular cert (grade, item identity; the live result page may also show PSA images of the encapsulated item — we did not bulk-inspect result pages). **It does not provide raw pre-submission phone photos.**

**Terms (checked 2026-11-27):**

Cert landing page:

> “PSA is providing access to its database for the sole purpose of confirming data regarding authenticated items with a particular certification number.”  
> — https://www.psacard.com/cert

Submission Terms, last updated 22 April 2026, §14, same sole-purpose limitation: https://www.psacard.com/termsandconditions

Submission Terms §23 (Data and Image Usage): PSA is “the exclusive owner of all Submission Content” (data, images, grader notes) and “may use and exploit such Submission Content for commercial and any other purposes.” The customer's license is narrow:

> “PSA grants Customer a limited, revocable license to use the Grader Notes for personal use, and to display, publish, or restate the Grader Notes (including an image thereof) for an item alongside a statement of the grade or image of the PSA certification label for that item, so long as Customer (x) represents the content of the Grader Notes in a complete and accurate manner and (y) clearly identifies the specific item to which such Grader Notes apply. Otherwise, Customer may not, whether or not through a third party, directly or indirectly publish, publicly display, recreate, sublicense, or create derivative works from any of the Grader Notes in any manner whatsoever without the prior written consent of PSA.”

Collectors User Agreement (last updated 29 September 2026), https://app.collectors.com/collectorsuseragreement?b=psa, §4 and restricted-activity clause 9:

> “Content included on the Services, including without limitation information, data, software, images photographs, videos, and other materials, including but not limited to PSA Card Facts … (collectively ‘Content’) is protected by copyright … Except as expressly authorized or licensed in writing, you may not copy, modify, delete, publish, transmit, participate in the transfer or sale, lease or rental of, create derivative works from or in any way exploit any of the Content or Rights, in whole or in part.”

> “It is strictly prohibited to modify, transmit, distribute, reuse, repost, ‘frame’ or use the Content for public or commercial purposes … without written permission from an authorized representative of Collectors…”

> “use any ‘deep-link’, ‘page-scrape’, ‘robot’, ‘spider’, or other automatic device, program, algorithm, or methodology, or any similar or equivalent manual process, to: (1) retrieve, scrape, access, acquire, copy, or monitor any portion of the Services or Content; (2) reproduce or circumvent the navigational structure or presentation of the Services or Content; or (3) data mine, obtain, or attempt to obtain any materials, documents, or information through any means not purposely made available through the Services”

**robots.txt** (https://www.psacard.com/robots.txt, retrieved 2026-11-27 via a public fetch that succeeded):

```
User-agent: *
Crawl-delay: 1
Disallow: /content/pdf/
Disallow: /dealers/gotodealer/
Disallow: /myaccount/
```

The file does not disallow `/cert`, but the User Agreement expressly forbids page-scrape / robots / data mining. robots.txt is not permission.

**Verdict: Forbidden** for building a test set by harvesting cert pages or images, automatically or by an equivalent systematic manual copy of the database. A card *owner* looking up *their own* cert to confirm a grade they already have, for first-party or opt-in records, is the intended “sole purpose” and is a different act. PSA's official Public API (https://www.psacard.com/publicapi, https://developer.collectors.com/) requires a PSA account and an access request; **we did not sign up**, so current methods, image rights, and rate limits were not verified first-hand. Even a later approved API key should not be assumed to grant a training/test-set license over PSA images. That would need written permission. **Gray** only for a future, counsel-reviewed official license or API use limited to confirming certs TenCheck already has a right to check.

### 3.2 PSA Population Report

**URL:** https://www.psacard.com/Pop  
**What it provides (official page, 2026-11-27):** “Official Record of all Gradings.” Search by set or player; “an exact count of each item graded, from PSA 1-10, plus category summaries”; “updated each day.” **No individual card photos, no raw pre-grade photos, no per-card labels.** Useful at most as a prior over how common each grade is for a spec, not as a vision test set.

**Terms:** Same Collectors User Agreement anti-scrape / no commercial reuse of Content, and same Submission Terms, as §3.1. Same robots.txt.

**Verdict: Forbidden** to harvest automatically. The report is also the wrong artifact for a labeled image set. Do not treat pop counts as if they were labeled photos. A future licensed data feed, if any, would still not solve the phone-photo domain problem.

### 3.3 eBay listings of graded slabs

**What it would provide:** Seller photos of slabs, a grade claimed on the label / title, sometimes a cert number. Almost never raw pre-grade phone photos of the same card. Image copyright typically remains with the seller; eBay has a license to host listings.

**Terms actually retrieved (2026-11-27):**

The eBay User Agreement page (https://www.ebay.com/help/policies/member-behavior-policies/user-agreement?id=4259) **timed out** on repeated fetches today. We therefore **do not quote the User Agreement**. The following was retrieved in full from the official Developers Program terms:

**eBay API License Agreement**, https://developer.ebay.com/join/api-license-agreement and https://developer.ebay.com/support/api-license-agreement, checked 2026-11-27:

Authorized use is limited to facilitating use of eBay Services. Intermediate copies of eBay Content may be made “only as necessary” and “must be deleted when they are no longer required for the purpose for which they were created.” Public Display of listing content is for promoting eBay and letting users search and browse listings; content “must be deleted” when it is no longer publicly available; listing information may not be more than six hours older than the eBay site.

Restricted Activities include:

> “Sell, rent, trade, distribute, lease (or otherwise commercialize), copy, store or modify eBay Content, other than for the purposes allowed by this API License Agreement.”

> “Use eBay Content, including without limitation any Personal Information, to train algorithms, conduct machine learning, develop synthetic data sets, train large learning models, and/or train artificial intelligence systems.”

We did not sign up for the eBay Developers Program. Even if TenCheck later did, this license is incompatible with keeping listing images as a grading test or training set.

**robots.txt** for ebay.com was not successfully retrieved today (fetches timed out). Marked **unverified**.

**Verdict: Forbidden** to scrape eBay, and **forbidden** (under the API License Agreement we did retrieve) to use eBay Content to train or to build a retained ML dataset. Not a source of raw pre-grade photos in any case.

### 3.4 Other marketplaces (TCGplayer, and a note on Meta / others)

**TCGplayer Terms of Service**, updated 27 September 2023, checked 2026-11-27: https://help.tcgplayer.com/hc/en-us/articles/205004918-Terms-of-Service

> “All of the content found on TCGplayer.com and websites under the TCGplayer.com domain, including graphics, text, buttons, logos, video, audio, downloadable files, pricing information and card databases, are the property of TCGplayer, Inc. and protected by United States and international copyright laws.”

> “You agree not to crawl, scrape or spider any of our websites without express permission from us.”

**TCGplayer API Terms**, updated 8 June 2022, checked 2026-11-27: https://help.tcgplayer.com/hc/en-us/articles/360061115874-TCGplayer-API-Terms-Conditions  
License, if access is granted, is only “for the purpose explicitly pre-approved by TCGplayer in writing.” Restricted activities include:

> “Collect content or information (including pricing information) from the Site using automated means (which includes using crawlers, scrapers, bots, robots, scripts, devices, browser plugins and add-ons or any other technology) other than through API access as provided by these API Terms.”

> “Access or collect content or information using TCG Content in order to build, enhance, improve or promote a similar or competitive website, product, or service.”

**robots.txt** (https://www.tcgplayer.com/robots.txt, 2026-11-27): `User-agent: *` with `Crawl-Delay: 10`, `Allow: /`, and some `/search`, `/login`, and seller-path disallows. An Allow and a crawl delay are not permission to build a commercial dataset, given the ToS scrape ban.

**Verdict for TCGplayer: Forbidden** to scrape; API use would require an approved application (we did not apply) and would not obviously cover a competing pre-grade model. Listings are also not typically raw pre-PSA phone photos.

**Meta / Facebook Marketplace.** Official Terms URLs (https://www.facebook.com/terms/ and https://www.facebook.com/legal/terms/plain_text_terms) **timed out** on 2026-11-27. We **did not independently verify** Meta's current wording and therefore do not quote it. Until those terms are successfully read, treat Marketplace as **not usable**: do not scrape it, do not assume listing photos are licensable.

**Mercari, COMC, Whatnot, Goldin, Heritage, and similar.** Not independently terms-checked today. Default rule: **do not scrape**, do not assume image reuse rights. Revisit only with a successful official-terms read and, if needed, counsel.

### 3.5 Reddit communities

**What it would provide:** Occasional raw card photos, sometimes with a later “got it back PSA 9” comment. Grades are unstructured and often unverified. Photo quality is uneven. User copyright remains with the poster; Reddit has a platform license.

**Reddit User Agreement**, effective / last revised 31 March 2026, checked 2026-11-27: https://redditinc.com/policies/user-agreement-march-31-2026

Limited personal license to use the Services. Without written agreement, a user may not “license, sell, transfer, assign, distribute, host, or otherwise commercially exploit the Services or Content,” “modify, prepare derivative works of … any part of the Services or Content,” or “access the Services or Content in order to build a similar or competitive website, product, or service, except as permitted under any Additional Terms.”

> “Access, search, or collect data from the Services by any means (automated or otherwise) except as permitted in these Terms or in a separate agreement with Reddit (we conditionally grant permission to crawl the Services in accordance with the parameters set forth in our robots.txt file, but scraping the Services without Reddit’s prior written consent is prohibited)”

**Public Content Policy**, updated 6 October 2026, checked 2026-11-27: https://support.reddithelp.com/hc/en-us/articles/26410290525844-Public-Content-Policy

> “Our terms have always aligned with our Default Open value — you can use Reddit content for non-commercial uses, such as learning and community, but talk to us if you have commercial purposes in mind.”

The same policy describes unauthorized bulk collection, including for generative AI, as misuse, and says Reddit licenses public content to commercial users and researchers under contractual restrictions. TenCheck was instructed not to contact anyone in this research pass.

**robots.txt** (https://www.reddit.com/robots.txt, 2026-11-27): the retrieved file opens with a pointer to the Public Content Policy and includes:

```
User-agent: *
Disallow: /
```

That default rule disallows general crawling. The file may contain additional bot-specific exceptions that were not fully re-listed here; either way, scraping is separately prohibited by the User Agreement, and commercial use requires a Reddit arrangement.

**Verdict: Forbidden** to scrape Reddit or to build a commercial test set from Reddit posts without a written Reddit license and without each poster's rights being addressed. Not a clean source of verified PSA labels. If a TenCheck user later *voluntarily* contributes their own Reddit-posted photo plus their cert, that is an opt-in first-party contribution, not a Reddit scrape.

### 3.6 Kaggle

**What it can provide:** Third-party uploaded datasets. Each dataset has its own license and, critically, its own **provenance**. Kaggle hosting is not a clean bill of rights.

**Kaggle Terms of Use**, effective 22 June 2025, checked 2026-11-27: https://www.kaggle.com/terms

You will not use the Services in a manner that:

> “3. ‘Crawls,’ ‘scrapes,’ or ‘spiders’ any page, data, or portion of or relating to the Services or Content (through use of manual or automated means);  
> 4. Copies or stores any significant portion of the Content;”

And, as to content you do not own:

> “you won’t use, copy, reproduce, modify, translate, publish, broadcast, transmit, distribute, perform, upload, display, license, sell or otherwise exploit for any purpose any Content not owned by you, (i) without the prior consent of the owner of that Content or (ii) in a way that violates someone else’s (including Kaggle’s) rights.”

**Acceptable Use Policy**, effective 22 June 2025: https://www.kaggle.com/aup — also forbids “excessive crawling of the content on the Services” and uploading data that violates others' IP.

**robots.txt:** https://www.kaggle.com/robots.txt returned **404** on 2026-11-27. Unverified.

Official dataset access (the Kaggle site/API, used as intended) can be OK **if and only if** the dataset license allows the use **and** the uploader had the right to grant it. A CC license on scraped eBay or PSA images does not clean the provenance.

**Candidate example (do not use as gold labels without a rights and provenance pass):** hobby datasets of “all Pokémon card images” are often official-art or catalog scans without PSA grades (wrong task). No Kaggle dataset was independently verified today as (a) openly licensed, (b) lawfully sourced raw phone photos, and (c) labeled with real PSA grades.

**Verdict: Gray** at the platform level (OK to use a lawfully licensed dataset through official means; Forbidden to scrape Kaggle). **No clearly OK grading test set was verified on Kaggle today.**

### 3.7 Hugging Face

**What it can provide:** Same as Kaggle — third-party repos, license on the card, provenance often thin.

**Hugging Face Terms of Service**, effective 15 September 2022, checked 2026-11-27: https://huggingface.co/terms-of-service

Uploaders warrant they have the right to post. Public repositories:

> “If you decide to set your Repository public, you grant each User a perpetual, irrevocable, worldwide, royalty-free, non-exclusive license to use, display, publish, reproduce, distribute, and make derivative works of your Content through our Services and functionalities”

> “When Content contains notice of a reasonable and customary license, (such as an open source license) such Content is intended to remain under the terms of such license when further accessed, distributed, or used.”

That platform license is **from the uploader**, and only if they actually owned or controlled the content. It does not wash a scrape of someone else's photos.

**robots.txt** (https://huggingface.co/robots.txt, 2026-11-27): `User-agent: *` / `Allow: /`. Again, not a substitute for dataset-level rights.

**Candidates inspected today (public dataset cards only; images were not downloaded into a TenCheck set):**

- `pacoalberola/Poke-Grader-Dataset-Images-PSA` (https://huggingface.co/datasets/pacoalberola/Poke-Grader-Dataset-Images-PSA, 2026-11-27). The dataset viewer listed filenames such as `ebay-cgc4p5-….jpg`. That naming is evidence of marketplace-sourced (and not even purely PSA) images. Treat as **forbidden / do not use** absent a documented lawful license from the rights holders. Also the wrong domain (listing/slab-like photos).
- `jyesr/pokemon-tcg-grading` (https://huggingface.co/datasets/jyesr/pokemon-tcg-grading, README fetched 2026-11-27). “Over 20K high quality Pokemon card front and back scans” with metadata. The data-fields line states: “Grade is on a scale of 1-10 and represents the **expected grade if this dataset was to be sent to PSA for grading**.” That is **not a real PSA label**. Source data is only described as “cropped and resized.” No license block was present in the README. **Do not use as gold PSA labels.** Even as a weak pre-training corpus, provenance and license are **gray / not cleared**.

**Verdict: Gray** at the platform level, same rule as Kaggle. **No clearly OK, real-PSA-label, raw-phone-photo test set was verified on Hugging Face today.** The two obvious grading datasets we opened are not usable as gold labels.

### 3.8 GitHub

**GitHub Terms of Service**, effective 27 April 2026, checked 2026-11-27: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service

> “By making a repository public, you grant other Users a nonexclusive, worldwide license to use, display, perform and reproduce (by forking) Your Content through the Service as permitted by GitHub's functionality. You may grant additional rights by adopting a license. If you post Content you did not create or own, you are responsible for ensuring it is licensed under terms that permit these uses.”

> “By choosing to contribute Content to a public repository, you are choosing to and directing us to make such Content accessible to everyone on the internet. Unless specifically set forth herein, these Terms do not restrict lawful access to or use of the contents of public repositories by third parties…”

Section D.9 (“Access Reciprocity”) addresses automated access of public content to train a commercial AI system; it is a reciprocity / anti-blocking clause, **not** a grant of rights in third-party images and not a reason to ignore a repo's license or a third party's copyright.

API use is subject to Section H (no token sharing to evade rate limits; abuse can cause suspension). **robots.txt** (https://github.com/robots.txt, 2026-11-27) is long and restrictive for many paths (including, for various user-agents, `/raw/`, archives, and search). Prefer the official API or a simple clone of a specific public repo over crawling github.com. The file itself says: “If you would like to crawl GitHub contact us via https://support.github.com?tags=dotcom-robots” and “We also provide an extensive API.”

**Verdict: Gray** per repository. A public repo with a clear open license, authored by someone who had the right to license *original* raw photos and real PSA grades, could be **OK**. A repo of scraped cert or marketplace images is **not**. No such clearly clean repo was verified today. Public GitHub projects that only *discuss* PSA data, without redistributing rights-cleared photos, are not a test set.

### 3.9 First-party and opt-in (the actually viable path)

| Source | Images | Real PSA grade | Raw pre-grade phone photo | Verdict |
|---|---|---|---|---|
| Alex photographs his cards, then submits them and records the return grade / cert | Yes, in-domain | Yes | Yes | **OK** |
| Users opt in, with a written license, to keep their TenCheck photos linked to a later self-reported (or owner-verified) cert | Yes, in-domain | Yes, if verified | Yes | **OK**, with privacy / consent design |
| Employees or contractors photographing *their own* cards under the same protocol | Yes | Yes | Yes | **OK**, with an agreement |

This is the plan's recommended backbone. It is slower than scraping and much closer to the product.

---

## 4. Verdict table (summary)

| Source | Verdict | Why |
|---|---|---|
| PSA Cert Verification | **Forbidden** as a harvest; owner lookup of an already-held cert is a different, intended use | Sole-purpose cert confirmation; PSA owns Submission Content; Collectors UA bans scrape / commercial reuse of Content |
| PSA Population Report | **Forbidden** to harvest; also the wrong artifact | Same UA / ToS; provides counts, not raw photos + per-card labels |
| PSA Public API (not signed up) | **Gray**, future only | Account and access request required (not done); even then, do not assume a training-set license for images |
| eBay graded-slab listings | **Forbidden** | API License Agreement forbids storing eBay Content and forbids using it to train ML / AI; UA text not independently retrieved today; wrong domain (slabs) |
| TCGplayer | **Forbidden** to scrape | ToS: no crawl/scrape/spider without express permission; API terms ban automated collection except approved API and ban use to build a similar/competitive service |
| Facebook Marketplace and other unreviewed marketplaces | **Forbidden** to scrape pending a verified terms read | Meta terms pages timed out today (unverified wording); default is do not scrape |
| Reddit communities | **Forbidden** without a written Reddit + user-rights path | UA bans scraping and use to build a similar/competitive service; Public Content Policy requires a commercial arrangement; robots.txt disallows general crawling |
| Kaggle datasets | **Gray** (platform); no cleared grading set found | Official download under a lawful license can be OK; scraping Kaggle is forbidden; provenance often fails |
| Hugging Face datasets | **Gray** (platform); inspected grading sets not usable as gold labels | Platform license is only as good as the uploader's rights; one set appears eBay-sourced; another uses “expected” not actual PSA grades |
| GitHub public repos | **Gray** per repo; none cleared today | Public + explicit open license + lawful original photos + real PSA grades could be OK; scraped dumps are not |
| First-party pre-submission photos + returned grades | **OK** | Owner-created photos; official grade as label; correct domain |
| User (or staff) opt-in with a written license | **OK** | Consent and license required; verify the cert without bulk-scraping PSA |

---

## 5. Recommended build plan (lawful path)

**Phase A — Protocol (before any volume).** Write a one-page capture protocol: card out of sleeve and top-loader; front and back; square to the camera; even light; all corners in frame; phone model recorded; optional tilt for chrome. Store photos before the card is shipped to PSA so the file dates predate the cert.

**Phase B — Seed set.** Alex (and, if willing, a small number of agreeing staff or friends photographing *their own* cards) builds the first labeled set. Target a **minimum of 100 complete front+back records** before any internal model bake-off is treated as meaningful, and do not publish an accuracy number at that size except as a clearly marked pilot (see §7).

**Phase C — Opt-in loop.** After product launch, invite users to attach a returned cert/grade to the photos they already submitted, under a short license. Verify grades by *the owner* confirming the cert, not by scraping psacard.com. Budget for selection bias (users may preferentially report good surprises or bad surprises).

**Phase D — Sampling design, not convenience dumps.** Stratify on purpose: Pokémon vs sports; modern vs vintage; dark-border and chrome/Prizm vs standard white-border; grades 7 / 8 / 9 / 10 especially, plus a smaller lower-grade tail; photo quality (good vs messy real-world). A set that is 90% obvious gem modern cards will flatter the model and will not measure the risk that matters.

**Phase E — Keep domain tags sacred.** Every record has a `domain` field. Headline metrics use `domain=raw_phone` only.

**Out of scope unless counsel later clears it:** PSA or Collectors licensed data, a Reddit data license, official marketplace APIs. Those would require signup, possibly payment, and written permission — none of which was done here.

---

## 6. Record schema

Suggested stored record (JSON or a table with the same fields). Keep raw images in object storage; the record holds paths, not pixels.

```json
{
  "record_id": "tc_eval_000123",
  "split": "test",
  "domain": "raw_phone",
  "card": {
    "category": "pokemon",
    "year": "1999",
    "set": "Base Set",
    "number": "4",
    "name": "Charizard",
    "language": "en",
    "variant_notes": "unlimited"
  },
  "photos": {
    "front_path": "s3://…/000123/front.jpg",
    "back_path": "s3://…/000123/back.jpg",
    "extra_paths": ["s3://…/000123/front_tilt.jpg"],
    "captured_at_local": "2026-11-27T13:04:00",
    "timezone": "America/Detroit",
    "device": "iPhone 16",
    "protocol_version": "tencheck-capture-v0"
  },
  "label": {
    "psa_grade": 9,
    "psa_qualifier": null,
    "cert_number": "12345678",
    "grade_verified_how": "owner_confirmed_cert",
    "grade_verified_on": "2026-11-27"
  },
  "source": {
    "type": "first_party_owner",
    "source_url": null,
    "date_retrieved": "2026-11-27",
    "contributor_id": "internal:alex",
    "image_license_notes": "Photographed by the card owner; license to TenCheck for evaluation and model improvement, granted 2026-11-27. Not sourced from PSA, eBay, or Reddit."
  },
  "exclusions": {
    "usable_for_headline_metrics": true,
    "reason_if_not": null
  }
}
```

Field rules:

- `domain`: `raw_phone` | `raw_scan` | `slab` | `other`. Headline metrics: `raw_phone` only.
- `split`: `train` | `val` | `test`. A test record never enters training.
- `psa_grade` is the official overall grade, including legal half-points. Do not coerce 8.5 to 8.
- `psa_qualifier` is `OC`, `MK`, `MC`, `ST`, `PD`, `OF`, or null.
- `cert_number` is stored when the owner provides it. Access-control it; it is an identifier.
- `grade_verified_how`: `owner_confirmed_cert` | `first_party_submission_return` | `other_documented`. Not `scraped_cert_page`.
- `source_url` is required when the photo or label was obtained from a public page; first-party records may set it to null.
- `image_license_notes` is mandatory. If the license is unclear, `usable_for_headline_metrics` is false.
- Do not store scraped PSA image binaries. Do not store eBay listing images.

---

## 7. Evaluation plan

### 7.1 Metrics (all computed on a frozen test split)

Let `y` be the official PSA overall grade (numeric, half-points allowed). Let `[L, H]` be the model's predicted range. Let `p` be the model's `confidence` (claimed P(y ∈ [L, H])). Optional internal mode `m` may be scored, but it is not the product promise.

1. **Exact match (point, secondary).** If a mode `m` is produced, `exact = 1{m = y}`. Report it, but never alone. Half-points count as distinct from the adjacent whole grades (an 8.5 is not an exact match to an 8).
2. **Within ±1.** `1{|m − y| ≤ 1}`. Useful, still secondary, and still not the product promise. State that 8 vs 9 is a commercially large miss even though it is “within ±1.”
3. **Range coverage (primary).** `1{L ≤ y ≤ H}`. This is what the product claims: the grade falls in the stated range.
4. **Range sharpness.** Mean width `(H − L)`, and the distribution of widths, among covered and uncovered items. A model that always emits 1–10 will have perfect coverage and is useless. Report coverage **and** width together; consider also a bounded metric such as coverage at mean width ≤ 1.0 or ≤ 1.5.
5. **Calibration of confidence ranges (primary).** Bin examples by stated `confidence` (for example 0.50–0.59, …, 0.90–0.99). In each bin, compare mean `p` to empirical coverage `P(y ∈ [L, H])`. Report a calibration curve, expected calibration error (ECE), and a reliability diagram. A “90% confident” range that covers only 60% of true grades is a failed product claim even if exact-match looks acceptable.
6. **Reshoot behavior.** Precision and recall of `reshoot_required` against a human photo-quality gold label, plus the grade-metric *conditional on* photos the product would actually score.
7. **Limiting-attribute agreement (diagnostic).** When a human rater (or a later grader note, if lawfully available) identifies the failing attribute, does it match `limiting_attribute`? This is explanatory, not a published accuracy stand-in.
8. **Subgroup scores.** Always break down by `category` (Pokémon vs sports), era, grade band (especially 7 / 8 / 9 / 10), and photo-quality bucket. A single blended number can hide the exact failure the business fears (false 10s).

Qualifiers: report separately whether MK/MC/OC presence was flagged, but do not fold qualifier errors silently into exact-match without a note.

### 7.2 Minimum sample sizes (draft policy)

These are planning floors, not a claim that the floors have been met.

| Use | Minimum n (usable `domain=raw_phone` test records, front+back, real PSA labels) | Notes |
|---|---|---|
| Internal smoke / pipeline check | 30 | Not for any accuracy sentence that could leave the building. |
| Marked **pilot** number, internal or clearly caveated | 100 | Report only with n, source, date, and “pilot.” Prefer at least 20 cards in each of grades 8, 9, and 10 if those grades will be mentioned. |
| Headline product accuracy (any public or sales-facing number) | **300**, and preferably **500+** | Plus a per-band floor: at least **40** test cards in each of 7, 8, 9, and 10 before quoting those bands. Lower grades may be pooled if rare, and must be labeled as pooled. |
| Calibration claim (“our 80% ranges cover ~80%”) | At least **50** items in each confidence bin that is advertised | If a bin is thinner, do not advertise that bin's calibration. |
| Subgroup claim (e.g. “on modern Pokémon”) | The same headline or pilot floors, applied *inside* the subgroup | Do not reuse the global n. |

If the set is smaller than the floor, the correct public sentence is that a labeled in-domain set is still being built, not a stretched percentage.

### 7.3 The reporting rule (non-negotiable)

**Every accuracy number states sample size, source, and date.** Required shape:

> “On a held-out test set of **n = 128** raw phone photos of cards later graded by PSA (source: first-party pre-submission photos, labels from returned certs; retrieved/labeled through **2026-11-27**), the predicted range covered the true grade on **81%** of cards (104 / 128), with mean range width **1.2** grades. Exact match of the internal mode was **54%** (69 / 128). These figures are a pilot and are not slab-photo results.”

Forbidden shapes:

- “~90% accurate” with no n.
- A number measured on slab or marketplace photos, described as pre-grade phone-photo accuracy.
- A number that mixes training and test cards, or that was measured after peeking at the test split.
- A number that uses “expected PSA grade” datasets as if they were official labels.
- Exact-match only, when the product outputs a range.

Re-run and re-date the numbers whenever the model, the capture protocol, or the test set changes. Keep a changelog of test-set membership so old numbers remain auditable.

### 7.4 Leakage and integrity

- Freeze the test split; no retraining on it.
- If the same physical card has several photo sessions, all sessions stay in the same split.
- Do not tune thresholds on test coverage.
- Record who can see test labels.
- Review opt-in data for selection bias before quoting it as if it were a random sample.

---

## 8. Decisions still needing Alex (also listed in the handoff)

1. Whether to fund and run the first-party pre-submission photography program as the gold standard, and at what initial n (this plan recommends starting toward 100, then 300+ before any sales-facing percentage).
2. Whether to ship a user opt-in “share your returned PSA grade” license, and who owns what.
3. Confirmation that no gray or forbidden source (PSA/eBay/Reddit harvests; Hugging Face/Kaggle sets with scraped or “expected” labels) will be used for published accuracy, and whether counsel should later consider an official PSA/Collectors license (not pursued in this pass).

---

*End of test-set-plan.md. Draft only. Terms and pages checked 2026-11-27. This document is not legal advice.*
