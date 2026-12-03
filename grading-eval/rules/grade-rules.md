# TenCheck grade rules v1.0.0: findings to PSA, CGC and SGC grades

Generated 2026-12-01 (America/Detroit). Machine file: [`grade-rules.json`](grade-rules.json), built by `build_rules.py` from `rules_psa.py`, `rules_cgc.py`, `rules_sgc.py`, `rules_schema.py`. Reference engine: `rules_engine.py`. Validator and golden tests: `python3 test_grade_rules.py -v` (29 tests, all passing).

> **Binding rule (Alex):** "It cannot absolutely cannot make up a score on its own it must use the actual data laid over their parameters to give a score period."
>
> The vision model reports **findings only**: centering from OpenCV, per-corner, per-edge and surface defects, each with an evidence crop and a confidence. This file is the only place grades come from. If the input is weak, the output is **retake** and no grade is given.

Disclaimer, shown with every result: **Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.**

## 1. How to read status

Every threshold object carries `status`, `interpretation`, `source_url` and `checked_date`. The status and the interpretation flag always agree:

| status | interpretation | Meaning |
|---|---|---|
| `published` | `false` | The number is copied from the grader's own page. Today that only covers centering ratios, plus labels, qualifiers and half-grade existence. |
| `assumption` | `true` | A TenCheck reading or design choice. Every mapping of grader prose onto our severity enums is an assumption, and the grader's own words are kept in `basis_quote`. |

**Bottom line: no grader publishes defect thresholds as counts or severities.** Only the centering ratios are hard numbers. Every corner, edge and surface limit in this file is a TenCheck interpretation of published prose, flagged as such.

## 2. Sources

| Grader | URL | Checked | How | What it gave |
|---|---|---|---|---|
| PSA | https://www.psacard.com/gradingstandards | 2026-12-01 | WebFetch (live) | PSA 10 full text with 55/45 front and 75/25 back, the MK qualifier, N1–N9, the eye-appeal essay, and the centering discretion footnote. Grades 9–1 sit in a JavaScript carousel that is not in the extracted text. `curl` gets HTTP 403. The 2026-11-09 Wayback HTML has no 9–1 text either. |
| PSA | https://www.gamestop.com/card-grading-service | 2026-12-01 | curl (HTTP 200), saved to `sources/gamestop-card-grading-2026-12-01.txt` | The full PSA 9–1 paragraphs with centering, the half-point blurb, and MK/MC. This is PSA's official submission partner republishing PSA's text. Marked `published` with a note: **re-read on psacard.com in a browser before any public claim.** |
| PSA | https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards | 2026-12-01 | WebFetch | Half grades, no 9.5, centering focus, and "five to ten percentage points better … at minimum". |
| CGC | https://www.cgccards.com/card-grading/grading-scale/ | 2026-12-01 | WebFetch (live) | Full text for Pristine 10, Gem Mint 10 and every step from 9.5 to 1, diamond-cut wording, AU/AA/ART, and Perfect 10 retired. |
| SGC | https://gosgc.com/card-grading/scale | 2026-11-28 | Live browser capture (`../sgc-live/sgc-live-2026-11-28.md` plus screenshot) | 10 PRI and 10 GM text, the 9.5 text, and one centering ratio per grade. The capture did not record SGC's defect wording for 9 and below. **2026-12-01 one-time re-read (Alex approved):** WebFetch returned HTTP 500; curl returned HTTP 403 (Cloudflare challenge page). No retry, no scraping. PSA defect proxy for 9 and below stays until a browser read succeeds. |

## 3. Findings schema (what the model and OpenCV must report)

- **Centering:** `front_lr`, `front_tb`, `back_lr` and `back_tb` are the larger-border share in percent, so 60 means 60/40. Each comes with a `confidence` and `uncertainty_points`, and OpenCV is the only producer. A face's value is max(lr, tb), following PSA's "most off-center part of the card".
- **Borderless / full-art:** `centering.design_borderless` is `{value, confidence}`. If it is true at confidence ≥ 0.90, centering is **not measurable**: there is no retake for null axes, the centering cap is omitted (measured ratios are ignored, so a filled 50/50 cannot inflate the grade), half-points that need a centering margin are blocked, the note is `centering not measurable`, and confidence gets the assumption ×0.90. If the flag is true below 0.90, the result is a retake.
- **Severity enum** (defined once in `findings_schema.severity_scale`), from best to worst:
  - `none`
  - `slight`: visible only under zoom or magnification
  - `minor`: visible to the naked eye on a close look
  - `moderate`: clearly visible
  - `heavy`
  - `severe`: extreme, edge-to-edge, or missing stock
- **Corners:** exactly 4 items, each `{position, severity, type, confidence, evidence_crop, face_worst}`. The types are `none`, `whitening`, `fraying`, `fuzzy`, `ding`, `rounding`, `bend` and `missing_piece`.
- **Edges:** exactly 4 items with the same fields. The types are `none`, `whitening`, `roughness`, `chipping`, `notching`, `ding` and `tear`.
- **Surface:** a list of `{type, face, severity, count, confidence, evidence_crop}`. The 18 types include `print_spot`, `print_line`, `scratch`, `scuff`, `gloss_loss`, `stain`, `wax_stain`, `crease`, `writing`, `focus_registration`, `border_discoloration`, `missing_surface`, `surface_break` and others.
  - `surface_scan_confidence` is required for each face. An empty list means "looked and saw nothing".
  - Crease severity: `minor` is light, `moderate` is moderate, `heavy` is heavy but not edge to edge, and `severe` is edge to edge. A crease that breaks the surface also adds `surface_break`.
- **Cut** (diamond cut, used by CGC only): `none`, `very_slight`, `slight`, `moderate`, `extremely_noticeable`, `near_miscut` or `miscut`.
- **Flags:**
  - `alteration_suspected`, as {value, confidence}
  - `holder_present`
  - `multiple_cards_or_slab`
  - `card_category`: sports, non_sports or tcg
- **Photo quality:** one entry per image, holding the numbers that §5 checks.

### Grade-step limits (what the Engineer encodes)

Each step has `centering {front_max, back_max, approximately}`, plus `corners`, `edges` and `surface` blocks, plus an optional `cut {max}`. Limits are numeric:

- `max_severity` means no item may be worse than this.
- `max_counts: {"minor": 1, "moderate": 0}` means "at most N items **at or worse than** that severity".
- Surface blocks have a `default` limit and per-type `rules`. A key can be `type` or `type@front`/`type@back`, and the face-specific key wins.
- Surface blocks can also have `groups` for "only one of the following" wording: `max_items` caps total items and `max_types` caps distinct types.
- `forbidden_corner_types` and `forbidden_edge_types` handle wording like PSA 1.5's "must be fully intact".

## 4. Algorithm (deterministic)

1. **Retake check.** Run every retake rule in §5. Any hit returns `status:"retake"` with its reasons, and no grade.
2. **Alteration.** If `alteration_suspected` is true with confidence ≥ 0.80, return `cannot_grade`. We never assert an N-code or AA from a photo.
3. **Per-attribute caps.** For each of centering, corners, edges, surface and cut, the cap is the highest step in list order whose block passes.
4. **Weakest attribute.** The base grade is the highest step at or below min(caps) that passes all attributes still in the cap set. If centering is not measurable, it is omitted from that set. Where two steps share grade 10, the first in the list is the special label (Pristine / 10 PRI) and the second is Gem Mint / 10 GM.
5. **Qualifiers.** PSA MK comes from writing and PSA MC from a miscut. A qualified card never gets a half-point.
6. **Half-points.** This applies to PSA and SGC with `mode:"rule"` (an assumption). The card gets base + 0.5 only if all of these hold:
   - it is unqualified
   - the base grade is between 2 and 8
   - centering beats the base step's limits by at least 5 points
   - exactly one non-centering attribute fails base + 1

   PSA never gets a 9.5. CGC publishes every half step explicitly, so the rule doesn't apply there.
7. **Range.**
   - The point grade uses the findings as reported.
   - `high` uses optimistic findings: centering minus its uncertainty, minus 2 more points on any "approximately" line, and every finding below 0.90 confidence moved one severity better.
   - `low` uses pessimistic findings: the same adjustments in the other direction.
   - If high − low > 1.0, the result is **retake**, not a guess.
8. **Confidence.** Take the minimum confidence across all findings. Multiply by 0.85 if low ≠ high, and by 0.90 if a binding block is an assumption. Labels: high ≥ 0.85, medium ≥ 0.70. While a grader has n < 30 scored official labels, the label is capped at **medium** and the output says `validated:false`.

The weakest-attribute cap and the range method are both TenCheck assumptions. They are tagged in `algorithm.range` and `algorithm.confidence`.

## 5. Retake cutoffs (all are TenCheck design assumptions, to be tuned once labeled slabs exist; the 30-slab test is on hold)

| id | Retake when | Why |
|---|---|---|
| finding_confidence | any corner, edge, surface, cut or alteration confidence **< 0.80**, or a surface_scan_confidence < 0.80 | The Engineer's 0.80 placeholder is **confirmed** (reasoning below). |
| centering_confidence | any axis confidence < 0.80 | The inner frame wasn't found reliably. |
| centering_uncertainty | any axis ± > 1.5 points | Published lines are 5 points apart, so a larger error flips grades. |
| range_too_wide | high − low > 1.0 | Uncertainty spans more than one grade. |
| missing_face / missing_finding | front or back missing; fewer than 4 corners or edges, a null axis, missing surface scan or alteration flag; for CGC, a missing diamond-cut finding | Gaps are never filled with a guess. |
| resolution / native_density | card long side < 1600 px, or a corner/edge crop < 18 native px/mm | About 18 px/mm resolves fraying (rubric v0 §6). |
| blur_global / blur_corner | Laplacian variance < 100 on the rectified card at 1600 px, or < 60 in any corner crop | A common OpenCV sharpness cutoff. |
| glare_global / glare_critical | > 1% of card pixels with V ≥ 250 and S ≤ 25, or any glare on a corner or the border band | Glare hides scratches and breaks centering. |
| quad / skew / aspect | quad not found or fit residual > 2 px; any corner angle off 90° by > 8° before rectification; rectified aspect > 1.5% off 63.5 × 88.9 mm | Perspective errors bias centering. |
| framing / occlusion / holder / multi | margin < 2% on any side; fingers or objects over the card; a sleeve or toploader; several cards or a slab | Out of domain. |

**Why the 0.80 floor holds:**

- It sits above the noise of a self-reported confidence from a vision model, but low enough that clean phone photos pass.
- Findings between 0.80 and 0.89 are accepted but widen the range by one severity in each direction. In practice an uncertain corner on a PSA 10 candidate gives a range of 8 to 10, which triggers `range_too_wide` and a retake. There is a golden test for this.
- So the effective bar at the high end is about 0.90, which is where the money is, without rejecting mid-grade cards for harmless uncertainty.
- Model confidences are **not calibrated yet**. Once labeled slabs exist, refit 0.80 and 0.90 against observed errors.

## 6. Per grader: published vs assumption

### PSA (11 steps; halves by rule; no 9.5)

**Published**, so `interpretation:false`:

| Grade | Front | Back |
| --- | ---: | ---: |
| 10 | ~55 | 75 |
| 9 | ~60 | 90 |
| 8 | ~65 | 90 |
| 7 | ~70 | 90 |
| 6 | 80 | 90 |
| 5 | 85 | 90 |
| 4 | 85 | 90 |
| 3 | 90 | 90 |
| 2 | 90 | 90 |
| 1.5 | ~90 | ~90 |
| 1 | none stated | none stated |

The ~ marks PSA's "approximately". Also published:
- the MK and MC qualifiers
- that half-points exist, with no 9.5
- the centering discretion footnote, which the engine **never** applies to the point grade
- N-codes, which are never asserted

The 9–1 figures come from PSA's partner page and need a psacard.com browser re-read before any public claim.

**Assumption:** every corner, edge and surface limit (33 blocks), the half-point rule details (5 points of centering margin and one capping attribute), and the "approximately" tolerance of ±2 on the high bound only.

### CGC (20 explicit steps)

**Published:** Gem Mint 10 at 55 front / 75 back, Mint 9 at 60/90 for sports and non-sports, the label set (Pristine 10, Gem Mint 10, and Perfect 10 retired), AU/AA/ART, and that every half step is defined.

**Assumption:**
- **Pristine 50/50.** CGC names no face, so it's applied to both faces with 0.5 points of measurement tolerance. Confirmed Alex 2026-12-01. Gem Mint 10 stays the published 55/45 front and 75/25 back.
- **Single-ratio steps (8 at 65, 7.5 at 65, 7 at 70, 6 at 75, 4.5 at 85, 3.5 at 90).** CGC never says front or back, so these use the stated ratio on the front, with the back at 90 inherited from Mint 9.
- **Steps with no ratio.** 9.5, 8.5, 6.5, 4, 3, 2.5 and 2 inherit the next lower published figure. **5 and 5.5 take 6's 75/25** (stricter than inheriting 4.5's 85/15). Confirmed Alex 2026-12-01.
- **TCG.** These are all `centering.tcg` objects: CGC publishes centering for sports and non-sports cards only, and TCG uses the same numbers.
- **Defects.** All corner, edge, surface and diamond-cut limits are interpretations of CGC's fairly detailed prose, such as "one dinged corner", "one light crease", and "edge to edge" creasing for a 2.

### SGC (13 steps; 9.5 and 1.5 explicit; other halves by rule)

**Published** (live capture 2026-11-28): the 10 PRI and 10 GM wording, "9.5: appears Gem at first glance, tiny flaw(s)", one ratio per grade, and "guidelines … no tweeners".

| Grade | Ratio |
| --- | ---: |
| 10 PRI | 50 |
| 10 GM | 55 |
| 9 | 60 |
| 8 | 65 |
| 7 | 70 |
| 6 | 75 |
| 5 | 80 |
| 4 | 85 |
| 3 | 90 |
| 2 | 90 |
| 1.5 | 90 |

8.5 and 7.5 share the ratio of 8 and 7.

**Assumption:**
- **Every centering limit has `interpretation:true`.** Alex 2026-12-01: check both faces. 10 PRI stays 50/50 on both faces. 10 GM and 9.5 use front 55 / back 75. Grades 9 through 1.5 use the published front ratio and back 90 (the PSA/CGC 75/25 → 90/10 pattern). Poor 1 still has no ratio.
- **9.5 centering** inherits 55/75 from 10 GM.
- **Defect proxy.** For grades 9 through 1, SGC's defect wording was not captured, so those blocks are a **proxy of PSA's limits**, marked `proxy_of: "psa:<grade>:<attr>"`.
- **Half-point rule.** It is borrowed from PSA.
- **Never output "Gold Label".**

There is a known oddity, which the validator reports as a warning rather than an error: SGC 9's PSA-proxy corners and edges are stricter than SGC's own 9.5 wording. The engine takes the highest passing step, so a card with one slight corner can be a 9.5 but never a 9 for that reason alone. This goes away once SGC's 9 wording is captured.

## 7. Golden cases (in tests)

| Findings | PSA | CGC | SGC |
|---|---|---|---|
| All clean, 50.3/50.4 | 10 GEM-MT | 10 Pristine | 10 PRI |
| Clean, 54 front / 70 back | 10 | 10 Gem Mint | 10 GM |
| Clean, 52 front / 80 back | 9 | 9 (9.5 inherits 75 back) | 9 (back now capped at 75 at Gem and 90 below) |
| Clean, 58 / 60 | 9 | 9 | 9 |
| Two slight corners, 52 / 55 | 8.5 | 10 Gem Mint | 9.5 |
| One light crease | 4.5 | 4.5 | 4.5 |
| Minor writing on back | 10 MK | 2.5 | (not tested) |
| 72 front | 6 | 6.5 (inherited) | 6 |
| Missing corner piece | 1 | 1 | 1 |
| Corner at 0.85 confidence on a PSA 10 | retake (8–10 range) | 10 | (not tested) |
| Clean, 80 front / 60 back | 6 | 4.5 (5/5.5 use 75/25) | 5 |
| Borderless, axes null, flag ≥ 0.90 | 10, note, no centering cap | 10 Pristine, note | 10 PRI, note |

Retake tests cover low finding confidence, corner blur, a holder, corner glare, skew, centering uncertainty, a missing back and a missing edge. There are also tests for cannot_grade on alteration, determinism, CGC TCG centering, borderless cards, and CGC 5/5.5 at 75/25.

## 8. Resolved questions (2026-12-01)

Alex: "All 7 as recommended", relayed via Chief. Recommendations below are the 9:01 wording (GL = Grading Lead, CoS = Chief of Staff).

1. **PSA 9–1 source.** GameStop partner-page text is OK for internal use. A psacard.com browser re-read is still required before any public claim. (Yes, GL.) The existing source note is unchanged.
2. **SGC public-page read.** One read of https://gosgc.com/card-grading/scale was approved (Yes, CoS). Tried once on 2026-12-01: WebFetch returned HTTP 500; curl returned HTTP 403 (Cloudflare "Just a moment..." challenge). No retry loop, no scraping. Defect wording for SGC 9 and below is still the PSA proxy. A browser read is still needed to replace it.
3. **SGC back centering.** Cap both faces (CoS, stricter). 10 PRI stays 50/50 both. 10 GM and 9.5 use front 55 / back 75. Grades 9–1.5 use the published front ratio and back 90. All remain `interpretation: true`.
4. **CGC Pristine and 5 / 5.5.** Pristine 10 50/50 stays on both faces (CoS). Gem Mint 10 stays the published 55/75. CGC 5 and 5.5 now use 6's 75/25, not 4.5's 85/15. *Chief's later paraphrase said "CGC 10"; the 9:01 question and CoS recommendation were about Pristine 10 only. Applied to Pristine 10 only.*
5. **Borderless / full-art.** Skip centering with a visible "centering not measurable" note. No retake (a retake cannot create a frame). Centering is excluded from the cap; measured values are ignored so a filled 50/50 cannot inflate the grade; half-points that need a centering margin are blocked; confidence gets the assumption ×0.90. A flag below 0.90 is a retake. (CoS.)
6. **Retake strictness.** More retakes near 10 are accepted. The cutoffs are unchanged: finding floor 0.80, certain 0.90, `range_too_wide` > 1.0. (Yes, GL.)
7. **PSA MK.** The engine keeps the numeric grade and adds the MK qualifier. No market-discount figure is added. (Yes, CoS.)

Not done and not needed now: no spend, no sign-ups, no contact with PSA, CGC or SGC, and no gosgc.com scraping. Nothing was published. Accuracy remains unvalidated for all graders (n = 0 slabs scored).
