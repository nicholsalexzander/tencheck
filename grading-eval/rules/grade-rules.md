# TenCheck grade rules v1.0.0: findings to PSA, CGC and SGC grades

Generated 2026-12-01, SGC section rebuilt 2026-12-02 (America/Detroit). Machine file: [`grade-rules.json`](grade-rules.json), built by `build_rules.py` from `rules_psa.py`, `rules_cgc.py`, `rules_sgc.py`, `rules_schema.py`. Reference engine: `rules_engine.py`. Validator and golden tests: `python3 test_grade_rules.py -v` (42 tests, all passing).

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
| SGC | https://gosgc.com/card-grading/scale | 2026-12-02 | Live browser capture by Chief (Cloudflare interstitial auto-passed), all 20 grade tabs verbatim: `../sgc-live/sgc-scale-2026-12-02.md`, copy at `sources/sgc-scale-2026-12-02.md` | Full wording for 10 PRI through 1, including defect wording for 9 and below. The page shows no last-updated date and the `*` after "four sharp corners" has no footnote. Supersedes the 2026-11-28 capture (`../sgc-live/sgc-live-2026-11-28.md`), whose centering ratios are unchanged. Only 4 of the screenshots in `screens-2026-12-02/` are usable; the .md is the record. |

## 3. Findings schema (what the model and OpenCV must report)

- **CV pre-check block:** `findings.precheck` is filled only by OpenCV / card-vision, never by the language model. It is required to grade. If the block is missing, the result is a fail-closed retake (`precheck_missing`). Measurements and thresholds live in the top-level `cv_prechecks` section (§12).
- **Is a trading card:** `is_trading_card` is required, as `{value: bool, confidence: 0-1}`. It reports whether the photo shows a loose trading card (sports, non-sports, or TCG) photographed as itself, not in a holder. Set `value` to false when the photo is a screen or screenshot (a photo of a phone, monitor, or TV), a printout or proxy, any other rectangle that is not a card, or a card inside a sleeve, toploader, or slab. This finding reports what is in the photo. The vision model must never assign a grade or score.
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
- **Cut** (diamond cut, used by CGC and, since 2026-12-02, SGC): `none`, `very_slight`, `slight`, `moderate`, `extremely_noticeable`, `near_miscut` or `miscut`.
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

1. **Retake check.** First run the three CV pre-checks in `cv_prechecks` (§12), before any Gemini call. A failure returns only that pre-check's reason, with no grade, subgrades, or range; `skip_vision_call_on_fail` is true. A missing `findings.precheck` block fails closed (`precheck_missing`). Then the `not_a_card` gate: if `is_trading_card` is missing, false, or has confidence below 0.80, the result is a retake with reason `not_a_card`, and no grade, subgrades, or range. The 0.80 boundary is inclusive (`value` true and confidence ≥ 0.80 may grade). Then the remaining retake rules in §5 (photo-quality, borderless, centering). `range_too_wide` is checked after the grade is computed. Any other hit returns `status:"retake"` with its reasons, and no grade.
2. **Alteration.** If `alteration_suspected` is true with confidence ≥ 0.80, return `cannot_grade`. We never assert an N-code or AA from a photo.
3. **Per-attribute caps.** For each of centering, corners, edges, surface and cut, the cap is the highest step in list order whose block passes.
4. **Weakest attribute.** The base grade is the highest step at or below min(caps) that passes all attributes still in the cap set. If centering is not measurable, it is omitted from that set. Where two steps share grade 10, the first in the list is the special label (Pristine / 10 PRI) and the second is Gem Mint / 10 GM.
5. **Qualifiers.** PSA MK comes from writing and PSA MC from a miscut. A qualified card never gets a half-point.
6. **Half-points.** The PSA-style +0.5 rule (`mode:"rule"`) applies to **PSA only** (an assumption). The card gets base + 0.5 only if all of these hold:
   - it is unqualified
   - the base grade is between 2 and 8
   - centering beats the base step's limits by at least 5 points
   - exactly one non-centering attribute fails base + 1

   PSA never gets a 9.5. CGC and SGC publish half steps explicitly (`mode:"explicit_steps"`), so the rule does not apply to them. SGC's 9.5, 8.5, 7.5 and 1.5 are explicit steps from SGC's own text. SGC's 6.5, 5.5, 4.5, 3.5 and 2.5 are defined only as the high end of the grade below, so they are never output (see section 6, SGC).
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
| not_a_card | `is_trading_card` is missing, `value` is false, or confidence **< 0.80**. Boundary is inclusive: `value` true and confidence **≥ 0.80** may grade. Runs first, before photo-quality, borderless, or centering. Distinct from `holder` / `multi`. | TenCheck will not score a photo that is not a confirmed loose trading card. The 0.80 floor is a TenCheck design assumption (`status: assumption`, `interpretation: true`) and should be calibrated on labeled photos. The app reads the user-facing message from `retake_rules[id=not_a_card].user_message`. |
| finding_confidence | any corner, edge, surface, cut or alteration confidence **< 0.80**, or a surface_scan_confidence < 0.80 | The Engineer's 0.80 placeholder is **confirmed** (reasoning below). |
| centering_confidence | any axis confidence < 0.80 | The inner frame wasn't found reliably. |
| centering_uncertainty | any axis ± > 1.5 points | Published lines are 5 points apart, so a larger error flips grades. |
| range_too_wide | high − low > 1.0 | Uncertainty spans more than one grade. |
| missing_face / missing_finding | front or back missing; fewer than 4 corners or edges, a null axis, missing surface scan or alteration flag; for CGC, a missing diamond-cut finding | Gaps are never filled with a guess. |
| resolution / native_density | card long side < 1200 px, or a corner/edge crop < 13.49 native px/mm | About 13.5 px/mm (was 1600 px / 18 px/mm); engineer assumption pending Grading Lead calibration on real photos. |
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

### SGC (15 steps built from SGC's own wording; rebuilt 2026-12-02)

Alex 2026-12-02, relayed via Chief: "Fix the SGC issue I don't want it to use PSA rules I want it to use its own rules if SGC is picked as the grading option."

**What changed.** Every `proxy_of: "psa:<grade>:<attr>"` block is gone. SGC's corner, edge, surface and diamond-cut limits are now built from the verbatim text of the 2026-12-02 capture (`../sgc-live/sgc-scale-2026-12-02.md`, saved at `sources/sgc-scale-2026-12-02.md`). Each step stores the full verbatim grade text (`definition_quote`), `definition_source_url`, `definition_checked_date` 2026-12-02 and `definition_capture_path`. Every block's `basis_quote` is a verbatim fragment of that text (a test checks this). The PSA-style +0.5 half-point rule no longer applies to SGC. Nothing in the SGC JSON reads a PSA or CGC value; a test searches the block for `proxy_of`, PSA/CGC URLs and `psa:`/`cgc:` strings.

**Steps (15):** 10 PRI, 10 GM, 9.5, 9, 8.5, 8, 7.5, 7, 6, 5, 4, 3, 2, 1.5, 1. **Not output (5):** 6.5, 5.5, 4.5, 3.5, 2.5 (listed in `unmodeled_grades` with SGC's text).

**Published** (SGC states it numerically; recorded in each centering block's `stated_ratio` with status `published`):

| Grade | Ratio SGC states |
| --- | ---: |
| 10 PRI | 50/50 |
| 10 GM | 55/45 or better |
| 9 | 60/40 |
| 8.5 | 65/35 |
| 8 | 65/35 |
| 7.5 | 70/30 |
| 7 | 70/30 |
| 6 | 75/25 |
| 5 | 80/20 |
| 4 | 85/15 |
| 3 | 90/10 |
| 2 | 90/10 |
| 1.5 | 90/10 |
| 9.5, 1 | none stated |

**Centering re-check vs the 2026-11-28 capture: no ratio differs.** Differences found: (a) 8.5 (65/35) and 7.5 (70/30) now have their own step instead of a PSA-style half-point; (b) 9.5 and Poor 1 still state no ratio; (c) the 11-28 file had paraphrased the 10 PRI / 10 GM text and dropped the `*` after "four sharp corners"; the 12-02 text has the asterisk on 10 PRI, 10 GM, 9 and 8.5; (d) the 11-28 file listed no wording for 7.5, 6.5, 5.5, 4.5, 3.5, 2.5.

**Assumption (everything below is `status: assumption`, `interpretation: true`):**
- Every centering block is an assumption because SGC names no face. The ratio itself is published (see `stated_ratio`). Alex 2026-12-01: check both faces. **The back limits (50 at 10 PRI, 75 at 10 GM and 9.5, 90 from 9 down to 1.5) are TenCheck's interpretation, not SGC text.** Confirmed 2026-12-02, Alex (relayed via Chief): "A: keep the current SGC back centering limits, labeled as our interpretation". Each centering block has `interpretation: true`, `status: assumption`, and `display_label`. The result-screen string is `graders.sgc.back_centering.display_label` = "SGC back centering: TenCheck interpretation". A rejected alternative (`same_ratio`, apply SGC's front ratio to the back) is not a switch and is not in the build.
- 9.5 centering inherits the 10 GM figure ("appears to be Gem Mint 10").
- All corner, edge and surface limits, and all diamond-cut limits.

**Interpretation and gap list (every one is an assumption the TS port carries as data):**
1. **The `*` after "four sharp corners" has no footnote** anywhere on the page (10 PRI, 10 GM, 9, 8.5). Read literally: no extra allowance beyond the text that follows.
2. **The page has no last-updated date.** `source_capture.page_last_updated` is null. Re-capture before any public claim.
3. **Guidelines, not rules.** SGC says the descriptions "are guidelines" and that "other factors ... might not be specifically noted". Unnamed defect types are treated as not allowed at 10 through 8.5 and carried from the nearest higher grade below that.
4. **"Not limited to" lists (9, 8.5, 8, 7.5).** Only the named defect families (gloss break/scratch, print line, focus/color, print spot) plus scuff and dent (scratch-family) are allowed. Stains, creases, tears and writing are not allowed at 9 through 7.
5. **Counts.** "A / one" = 1; "a few" = 3; "some" = 3 (fewer than all four corners); "flaw(s)" at 9.5 = 1 per attribute so 9.5 is never looser than 9. These counts are TenCheck's.
6. **Severity mapping of SGC's words.** "tiny", "slight nick", "very minor", "under close examination" = `slight` (grades 10 to 8). "minor", "small", "light", and "slight ... may be evident" at 7 and 6 = `minor`. "slightly rounded", "minor rounding" (5), "modest", "noticeable", "more evident", "stronger creasing", "gloss may be lost" = `moderate`. "poorer focus", "more rounded but not excessive", "heavy ...", "rounded and/or fraying", "pinhole(s)", "discoloration" at 2 = `heavy`. Missing portions = `severe`. "VERY slight crease" at 5 = crease `slight`, count 1. "Light hairline crease" at 4 = crease `minor`, count 2 (one or both sides). "Light tear or surface break" = `minor`, count 1.
7. **Vague or non-defect wording by grade.**
   - **9.5:** "a tiny flaw(s)" names no type; soft surface types at `slight`, one in total.
   - **8 vs 8.5 surface:** "small" vs "minor" flaws read as the same size, so their surface limits are equal; centering and corners separate them.
   - **7.5:** only "very minor wear on one corner" is named; it is not allowed to be stricter than 8, so corners use 8's limit.
   - **5 vs 4 corners:** "minor rounding or fuzzing" and "slightly rounded" are near-synonyms; both are `moderate`. Creasing, surface and centering separate them.
   - **3:** "stronger creasing", "poorer focus", and "more noticeable" staining name no counts or types beyond those.
   - **2, 1.5, 1:** "usually exhibits one or more / several / many of these characteristics" is not a measurable limit. 2 allows each named type up to `heavy`; 1.5 up to `severe`; 1 is the floor and always passes.
   - **Edges:** SGC names edges only at 6 ("slight notching") and 5 ("roughness or chipping along edge (no layering)"), and "light tear" at 4. Edge limits at other grades are conservative readings (none at 10 PRI, one slight at 10 GM through 9, three slight at 8.5 through 7, carried forward below 4).
   - **Corner type "missing_piece":** forbidden at 2 and above. At 1.5, "a small portion of the card may be missing" allows one corner (severe, count 1); two or more missing corners fall to 1.
   - **Types SGC never names** (`staple_hole`, `warping`): only the floor (1) accepts them.
   - **Writing:** SGC lists "ink or pencil marking(s)" only at 2 and below; SGC has no MK-style qualifier, so writing caps the grade at 2 and adds no qualifier.
8. **Diamond cut.** SGC names it at 7 ("slightly skewed") and 6 ("skewed cut may be more evident"). `slight` allowed at 7, `moderate` at 6 and carried below. Grades 10 through 7.5 allow none, so a `very_slight` cut caps SGC at 7. **SGC now requires a cut finding; a missing one is a retake** (same as CGC).
9. **Plus grades with no criteria** (6.5 EX/NM+, 5.5 EX+, 4.5 VG/EX+, 3.5 VG+, 2.5 GOOD+): "A [grade] card that exhibits high-end overall quality and eye appeal." There is nothing measurable, so they are never output; a card that meets the base grade is that whole grade (rounds down). SGC itself says it "eliminates tweeners".
10. **Monotonic.** The old SGC 9 vs 9.5 WARN is gone because 9 no longer borrows PSA's stricter corners/edges: SGC 9 and 9.5 both allow one slight corner. A test checks severity, count, centering and cut dominance for every consecutive SGC step.
11. **Not on the page:** no Authentic/A grade, no "Gold Label", no no-grade codes. Suspected alteration still returns `cannot_grade`. Never output "Gold Label".

## 7. Golden cases (in tests)

| Findings | PSA | CGC | SGC |
|---|---|---|---|
| All clean, 50.3/50.4 | 10 GEM-MT | 10 Pristine | 10 PRI |
| Clean, 54 front / 70 back | 10 | 10 Gem Mint | 10 GM |
| Clean, 52 front / 80 back | 9 | 9 (9.5 inherits 75 back) | 9 (back now capped at 75 at Gem and 90 below) |
| Clean, 58 / 60 | 9 | 9 | 9 |
| Two slight corners, 52 / 55 | 8.5 | 10 Gem Mint | 8.5 (was 9.5 under the PSA proxy; 8.5 = "a few minor flaws") |
| One light crease | 4.5 | 4.5 | 4 (was 4.5; no PSA +0.5 for SGC) |
| Minor writing on back | 10 MK | 2.5 | 2 (ink/pencil named only at 2 and below; no qualifier) |
| 72 front | 6 | 6.5 (inherited) | 6 |
| Missing corner piece | 1 | 1 | 1.5 (was 1; "a small portion of the card may be missing") |
| Corner at 0.85 confidence on a PSA 10 | retake (8–10 range) | 10 | (not tested) |
| Clean, 80 front / 60 back | 6 | 4.5 (5/5.5 use 75/25) | 5 |
| Borderless, axes null, flag ≥ 0.90 | 10, note, no centering cap | 10 Pristine, note | 10 PRI, note |
| One slight corner (SGC own wording) | 8.5 | 10 Gem Mint | 9.5 |
| One minor fuzzy corner | 7.5 | 9 | 7 |
| One very slight crease | 4.5 | 4.5 | 5 |
| Slight print line | 10 | 9.5 | 9.5 |
| Three minor scratches | 4.5 | 7.5 | 8.5 |
| Diamond cut `slight` / `moderate` | 10 | 7.5 / 6.5 | 7 / 6 |
| Cut finding missing | graded | retake | retake |

Retake tests cover low finding confidence, corner blur, a holder, corner glare, skew, centering uncertainty, a missing back and a missing edge. There are also tests for cannot_grade on alteration, determinism, CGC TCG centering, borderless cards, and CGC 5/5.5 at 75/25. The `NotACard` class covers the identity gate: false, missing, and confidence 0.79 retake; 0.80 grades normally (inclusive); the check runs before borderless and centering; all three graders share the reason and the user-facing message. SGC has its own test class (`SgcOwnRules`): no `proxy_of` or PSA/CGC reference anywhere, every step cites the 2026-12-02 capture verbatim, stated ratios match the capture, plus-grades never output, monotonic limits, and golden cases from SGC's own limits.

## 8. Resolved questions (2026-12-01)

Alex: "All 7 as recommended", relayed via Chief. Recommendations below are the 9:01 wording (GL = Grading Lead, CoS = Chief of Staff).

1. **PSA 9–1 source.** GameStop partner-page text is OK for internal use. A psacard.com browser re-read is still required before any public claim. (Yes, GL.) The existing source note is unchanged.
2. **SGC public-page read.** One read of https://gosgc.com/card-grading/scale was approved (Yes, CoS). Tried once on 2026-12-01: WebFetch returned HTTP 500; curl returned HTTP 403 (Cloudflare "Just a moment..." challenge). No retry loop, no scraping. *Superseded 2026-12-02: Chief captured the page in a real browser; SGC defect limits now come from SGC's own wording (see section 6, SGC and section 9).*
3. **SGC back centering.** Cap both faces (CoS, stricter). 10 PRI stays 50/50 both. 10 GM and 9.5 use front 55 / back 75. Grades 9–1.5 use the published front ratio and back 90. All remain `interpretation: true`. **Closed 2026-12-02**, Alex (relayed via Chief): "A: keep the current SGC back centering limits, labeled as our interpretation". The back figures stay as set on 2026-12-01 and are labeled as TenCheck's interpretation, not SGC text. Result-screen label: `graders.sgc.back_centering.display_label`.
4. **CGC Pristine and 5 / 5.5.** Pristine 10 50/50 stays on both faces (CoS). Gem Mint 10 stays the published 55/75. CGC 5 and 5.5 now use 6's 75/25, not 4.5's 85/15. *Chief's later paraphrase said "CGC 10"; the 9:01 question and CoS recommendation were about Pristine 10 only. Applied to Pristine 10 only.*
5. **Borderless / full-art.** Skip centering with a visible "centering not measurable" note. No retake (a retake cannot create a frame). Centering is excluded from the cap; measured values are ignored so a filled 50/50 cannot inflate the grade; half-points that need a centering margin are blocked; confidence gets the assumption ×0.90. A flag below 0.90 is a retake. (CoS.)
6. **Retake strictness.** More retakes near 10 are accepted. The cutoffs are unchanged: finding floor 0.80, certain 0.90, `range_too_wide` > 1.0. (Yes, GL.)
7. **PSA MK.** The engine keeps the numeric grade and adds the MK qualifier. No market-discount figure is added. (Yes, CoS.)

Not done and not needed now: no spend, no sign-ups, no contact with PSA, CGC or SGC, and no gosgc.com scraping. Nothing was published. Accuracy remains unvalidated for all graders (n = 0 slabs scored).

## 9. Change note, 2026-12-02: SGC uses its own rules

Alex, relayed via Chief: "Fix the SGC issue I don't want it to use PSA rules I want it to use its own rules if SGC is picked as the grading option."

- Chief captured https://gosgc.com/card-grading/scale in a real browser (all 20 grades, verbatim): `../sgc-live/sgc-scale-2026-12-02.md`, copy at `sources/sgc-scale-2026-12-02.md`.
- Removed every `proxy_of` PSA borrowing from SGC at every grade. SGC corner, edge, surface and diamond-cut limits are built from SGC's own wording. The PSA-style +0.5 rule no longer applies to SGC.
- Added explicit SGC steps 8.5 and 7.5 (own text). 6.5, 5.5, 4.5, 3.5 and 2.5 have no measurable criteria and are never output.
- Centering ratios re-checked: none differ from the 2026-11-28 capture.
- **SGC back centering, closed 2026-12-02.** Alex (relayed via Chief): "A: keep the current SGC back centering limits, labeled as our interpretation". Limits stay 50 at 10 PRI, 75 at 10 GM and 9.5, 90 from 9 down to 1.5, all `interpretation: true`. User-facing label: `graders.sgc.back_centering.display_label` = "SGC back centering: TenCheck interpretation". The rejected `same_ratio` alternative is not in the build.
- `rules_schema.py`: missing-cut retake text now says "CGC and SGC". No engine change.
- Full interpretation and gap list: section 6, SGC.

## 10. Not a card (identity gate)

Alex, 2026-12-02, relayed via Chief: build the not-a-card safe fail. This is a TenCheck design choice, not a published grader rule.

- **Finding.** `findings_schema.is_trading_card` is required: `{value: bool, confidence: 0-1}`, the same shape as `flags.alteration_suspected` and `centering.design_borderless`. It reports what the photo shows. The vision model must never assign a grade or score from it.
- **What counts as not a card.** A screen or screenshot (a photo of a phone, monitor, or TV); a printout or proxy; any other rectangle that is not a card; and a card inside a sleeve, toploader, or slab.
- **Engine rule.** Applied after the CV pre-checks (§12) and before any grading, for every grader (PSA, SGC, CGC), and before photo-quality, borderless, and centering checks. If `is_trading_card` is false, missing, or has confidence under 0.80, the result is a retake with reason `not_a_card`, and no grade, no subgrades, and no range. The boundary is inclusive: `value` true and confidence ≥ 0.80 may grade.
- **Threshold.** `retake_rules[id=not_a_card].threshold` is 0.80, with `status: assumption` and `interpretation: true`. It should be calibrated on labeled photos (loose cards vs screens, printouts, proxies, other objects, and cards in holders).
- **User-facing message.** One short, plain, friendly message covers both "this doesn't look like a trading card" and "take the card out of its sleeve, toploader or slab". The app must read it from `retake_rules[id=not_a_card].user_message`. It is not PSA-branded and is never accusatory. `holder` and `multi` remain separate photo-quality retakes; when the identity gate fires, only `not_a_card` is returned.
- **Goldens.** Shared default findings set `is_trading_card` to `{value: true, confidence: 0.95}`. Existing real-card golden grades are unchanged.

## 11. Change note, 2026-12-02: not-a-card safe fail

Alex, relayed via Chief: "Yes, build the not-a-card safe fail as a new open PR on top of #13".

- Added required finding `is_trading_card` (`{value, confidence}`) and retake reason `not_a_card`.
- Threshold 0.80 is inclusive and marked a TenCheck assumption; calibrate on labeled photos.
- User-facing message lives on the retake rule. One message covers not-a-card and cards still in a sleeve, toploader or slab.
- The check runs first, before photo-quality, borderless, and centering, for PSA, SGC and CGC. No grade, subgrades, or range on a miss.
- Real-card goldens now include `is_trading_card: {value: true, confidence: 0.95}` and keep their previous grades.
- Baseline JSON for this change: `grade-rules.json` ff9acbf9. See `CHANGES-2026-12-02-not-a-card.md` and `CHANGES-2026-12-02-not-a-card.diff`.

## 12. CV pre-checks (before Gemini)

Alex, 2026-12-02, relayed via Chief: "Can we do all bullets but that?" This approves three free, deterministic CV pre-checks with no ML model. They run on the photo before any Gemini call. Any failure is a retake with no grade, and Gemini is skipped (`cv_prechecks.skip_vision_call_on_fail: true`). Gemini's `is_trading_card` gate remains the backup, after the pre-checks and before grading.

Policy, also written in the JSON: a false reject of a real card is worse than a missed non-card, because Gemini still backs this up. Every threshold is a labeled, uncalibrated TenCheck assumption (`status: assumption`, `interpretation: true`, `checked_date: 2026-12-02`) and should be calibrated on labeled photos. The values lean toward letting photos through.

The shipping section is the top-level key `cv_prechecks`. Each check is `cv_prechecks.checks[]` with `id`, `measurement`, `threshold`, `direction`, `reason_id`, `user_message`, and provenance. `must_not_reject[]` (case and how each check avoids rejecting it) lives inside `cv_prechecks` as well.

### Checks

1. **card_like** (`precheck_not_card_like`). A fitted quadrilateral whose short/long ratio is near a standard card (63.5 × 88.9 mm, the same millimetres as `retake_rules.aspect`; informal 63 × 88 ≈ 0.716 is not used), plus printed-ink texture **or** color. A visible border is not required, so borderless and full-art cards pass on shape and print alone. Fail if `quad_detected` is false, or `aspect_error_pct` > 20, or both `print_energy` < 1.5 and `colorfulness` < 3.0. The 20% aspect allowance is loose on purpose (slight perspective). It does **not** reuse the tight 1.5% `retake_rules.aspect` or 2.0 px `retake_rules.quad` residual, so those later photo-quality reasons are not stolen or contradicted. PR #15 already reads those tight limits via `retakeNum()`; leave them there for the later pass.

2. **screen_moire** (`precheck_screen`). A phone or monitor pixel grid: regular periodic high-frequency 2D peaks in an FFT of the card region. The low-frequency disk (r < 16 cycles/image) is ignored so rainbow holo banding does not score. A single-direction texture (etched foil) has no 60–120° companion peak and scores 0. Fail if `grid_score` > 0.06 (equal to 0.06 still passes).

3. **holder_plastic** (`precheck_holder`). A slab or toploader, detected by a continuous outer rigid edge, a double outline (the fitted card quad is the inner contour; the outer contour must lie *outside* the card, with a roughly uniform gap on at least three sides in a toploader/slab range, and a low-print-energy, low-colorfulness band between them), specular reflection bands along the edges, and an optional slab-label area. A printed inner border or art box inside the card is not a double outline. Fail if `signal_count` ≥ 2 **and** at least one of those signals is `rigid_outer_edge` or `slab_label`. `double_outline` plus `edge_specular_bands` alone must not fail a loose card. A bright spot or glare alone must never fail (one signal is not enough; a compact hotspot is not a band). Screen_moire is unchanged (Engineer's screen fixtures already fail with good margin).

User-facing messages are on each check (`user_message`). They are short, plain, friendly, and not PSA-branded. If a pre-check fails, the result carries only that pre-check's reason.

### must_not_reject

holo/foil; borderless or full-art; dark or black borders; glare or hotspots; slight perspective tilt; off-white or cream vintage stock; textured or etched foil. Each case has a `how` string in the JSON explaining how the checks avoid rejecting it.

### Input and missing block

Measurements live on `findings.precheck`, computed by CV, kept apart from vision findings. If the block is missing, the engine fails closed with `precheck_missing` (a retake, not a guessed pass). Real-card golden fixtures include passing measurements, so existing grades stay byte-identical.

Reference algorithms (for identical web and mobile numbers) are in `precheck_reference.py`, labeled uncalibrated.

Known gap: `enclosedByObject` (card-locator.ts, the enclosing-object veto on a located outline) has no Python port. `precheck_reference.py` documents the gap and does not implement it. The veto-only 0.75 floor is `enclosed_veto_floor` in the JSON (`enabled` false by default; env `TENCHECK_ENCLOSED_VETO_FLOOR` overrides in both directions).

## 13. Change note, 2026-12-02: CV pre-checks

Alex, relayed via Chief: "Can we do all bullets but that?"

- Added top-level `cv_prechecks` with `skip_vision_call_on_fail`, `checks[]`, `must_not_reject[]`, and a fail-closed `missing_block`.
- Engine order is now: CV pre-checks, then `is_trading_card`, then photo-quality / borderless / centering, then grading.
- Thresholds are conservative, uncalibrated assumptions. Python reference plus synthetic tests live in `precheck_reference.py` and `test_precheck_reference.py`.
- Real-card goldens include passing `findings.precheck` measurements and keep their previous grades. PSA, CGC and SGC grader blocks are unchanged.
- Baseline JSON for this change: `grade-rules.json` d529abe1. See `CHANGES-2026-12-02-precheck.md` and `CHANGES-2026-12-02-precheck.diff`.

## 14. Change note, 2026-12-02: holder margin

Engineer's must_not_reject run of PR #15 showed every real-card fixture passing, but with `double_outline` firing on all seven (`signal_count` 1). One more spurious signal (for example edge glare read as `edge_specular_bands`) would have false-rejected a loose card as `precheck_holder`. The cause was the old search, which accepted a second ridge *inward* of the fitted card quad — the printed border's inner frame, or the art box.

- Tightened `double_outline` (and the band test on `rigid_outer_edge`) so the outer contour must lie outside the fitted card quad, with a uniform gap in a conservative toploader/slab range, and low print energy / colorfulness in the inter-contour band. Threshold keys are labeled assumptions; justifications are in the JSON notes and in `CHANGES-2026-12-02-holder-margin.md`.
- Fail rule is now `signal_count >= min_signals` **and** at least one of `rigid_outer_edge` or `slab_label` (`require_outer_or_label`). `double_outline` plus `edge_specular_bands` alone cannot fail a card.
- `screen_moire` is unchanged. Engineer's `reject_screen` / `reject_screen_grid` already fail with good margin.
- New synthetics: a printed inner border frame alone is not `double_outline`; a real card plus edge glare stays under the holder threshold. Holder synthetics still fail. 35 real-card goldens stay byte-identical.
- Baseline JSON for this change: `grade-rules.json` f21d5b02. See `CHANGES-2026-12-02-holder-margin.md` and `CHANGES-2026-12-02-holder-margin.diff`.
