# Multi-grader eval implications (2026-11-28)

Alex asked to add CGC and SGC alongside PSA and let the user pick a grader. Rubric v0 (`../rubric-v0.md`) and this harness were PSA-only: labels used `psa_cert` / `psa_grade`, and `eval.py` snapped midpoints to the PSA scale (no 9.5). Official fee and scale research is in `grader-fees.md` and `grader-fees.json`. SGC official pages could not be read on this date; treat every SGC number as UNVERIFIED until a successful official recheck.

## Recommendation: one condition assessment, mapped per company

Predict **one per-axis condition assessment** (centering, corners, edges, surface, eye appeal, plus photo-quality / reshoot flags already in rubric v0). Then map that assessment through **per-company published scale rules** to a numeric grade and, where the company distinguishes 10s, a `grade_label`.

Do **not** train a separate black-box grade head per company as the primary approach. The defect axes are shared. What differs, and what the user is choosing, are the published rules:

- **A 10 is not the same thing at each company.** Official CGC Pristine 10 requires **50/50** centering and, per the scale-page intro, a card that is flawless under **10-times magnification**, with a special Pristine 10 label. Official CGC Gem Mint 10 is a 10 that fails one Pristine criterion, with centering not to exceed approximately **55/45** front and **75/25** reverse ([CGC grading scale](https://www.cgccards.com/card-grading/grading-scale/), 2026-11-28). Official PSA GEM-MT 10 is “virtually perfect,” with the same **55/45** front and **75/25** reverse ceiling, a possible slight printing imperfection, and stated eye-appeal discretion ([PSA grading standards](https://www.psacard.com/gradingstandards), 2026-11-28). CGC **Perfect 10** is retired and no longer assigned. SGC Pristine 10 / Gold Label 10 vs Gem Mint 10 remains **UNVERIFIED** (official site unread, 2026-11-28).
- **Half-grade policy differs.** CGC publishes halves through **Mint+ 9.5**. PSA officially has halves inside 1–10 **except there is no PSA 9.5**; a PSA half-point is the high end of the grade, not the midpoint, and usually needs centering 5–10 percentage points better than the listed whole-grade tolerance ([PSA half-grades article](https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards), effective 2008-02-01, rechecked 2026-11-28).
- **Lower-grade centering is not a single shared table.** Official CGC Mint 9 uses **60/40** front and **90/10** back for sports / non-sports, with different TCG wording (manufacturing or handling defects rather than that same centering sentence). Official CGC Near Mint/Mint 8 uses **65/35** for sports / non-sports, and further official ceilings are listed down the scale (see `grader-fees.md`). Official PSA centering for grades **1–9 was UNVERIFIED** on this check because the live standards page did not yield those rows in extracted text. Do not invent PSA 1–9 tolerances; recheck [psacard.com/gradingstandards](https://www.psacard.com/gradingstandards) in a full browser before encoding them. SGC tolerances are UNVERIFIED.
- **Subgrades are not a common product.** CGC no longer offers them ([merger article](https://www.cgccards.com/news/article/11754/cgc-cards-merger/)). PSA does not publish a standard numeric subgrade scale. SGC is UNVERIFIED.

Mapping is still **not fully deterministic**. PSA’s published eye-appeal discretion, CGC’s Pristine vs Gem Mint 10 split (50/50 and 10x magnification vs 55/45), and any unpublished SGC rule once the official page is read, all mean a rule table cannot replace an official slab label. The model should remain explainable (“centering 56/44 fails CGC Pristine, may still be CGC Gem Mint 10 / PSA 10 if other axes hold”) so a submit-or-don’t verdict can show the fee from `grader-fees.json` next to the mapped grade for the grader the user picked.

## Reference cards: yes, with a floor per grader

**Yes — we need CGC- and SGC-slabbed, team-owned (or later user-opt-in) reference cards.** A mapped estimate is not an official grade, and accuracy may only be reported against official labels from that same company.

Minimums, applied **separately** to each grader:

- **n = 30** official-grade, in-domain, team-owned or later user-opt-in cards before the harness or the app may display any accuracy rate for that grader. This is the existing internal smoke floor (`PUBLIC_CLAIM_MIN_N` in `eval.py`). Below 30, show **n** and an **unvalidated** (or clearly lower-confidence) label. Do not quote a percentage.
- **n = 300** official-grade in-domain cards per grader before any **public** accuracy claim, same as `test-set-plan.md` §7.2, never satisfied by pooling PSA+CGC+SGC.
- For CGC (and SGC once official 10-labels are verified), do not headline a **Pristine vs Gem Mint / Gold Label** accuracy figure until that specific `grade_label` has its own n at the same floors.
- Gray or forbidden sources stay banned: no PSA/CGC/SGC cert lookup, population reports, eBay, TCGplayer, Reddit, or “expected grade” sets in an accuracy number.

SGC reference-card collection can start as soon as cards are in hand, but no SGC accuracy rate should ship until official scale rules are verified and n ≥ 30 official SGC grades are scored.

## Labels schema

Replace the PSA-only pair with grader-agnostic columns, and keep the old names as aliases so existing CSVs still load:

| New column | Role | Legacy alias |
| --- | --- | --- |
| `grader` | `PSA`, `CGC`, or `SGC`. Missing or blank defaults to **PSA**. | (none; default) |
| `cert` | Official cert number | `psa_cert` |
| `grade` | Official numeric grade (CGC/SGC 10s still need a label) | `psa_grade` |
| `grade_label` | Official wording: `GEM-MT 10`, `Pristine 10`, `Gem Mint 10`, `Mint+`, `Gold Label 10` (SGC wording only after official verification), etc. | (none) |

`data/labels.csv` now includes both sets of columns. `eval.py` prefers `grader` / `cert` / `grade` / `grade_label`, falls back to `psa_cert` / `psa_grade`, and keeps `psa_*` populated as aliases on the `Label` object.

## Harness and app reporting

- Report exact match, ±1, range coverage, and calibration **per grader**, each with its own **n**, **data source**, and **date range**. Never pool those rates across PSA, CGC, and SGC. A 50% pooled figure from 2/2 PSA and 0/2 CGC is misleading.
- Snap midpoints to that grader’s official numeric steps: PSA has no 9.5 (ties break down, so a 9–10 midpoint becomes 9); CGC (and SGC once verified) keep 9.5.
- A grader with n below 30 is **unvalidated**. The app should show lower confidence or an **unvalidated** badge for that grader’s estimate, and must not present the estimate as a measured accuracy rate.
- SGC fees, turnaround, and scale text stay **UNVERIFIED** until official pages are read. The app should not run a fee-based submit-or-don’t verdict for SGC on an unverified price.
- Disclaimer, always visible, for every grader the user can pick:

  > Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC.

## Harness change in this pass

`eval.py` now accepts the new columns with a PSA default, reports per-grader sections when more than one grader is present (no pooled headline rates), and keeps single-grader / legacy-CSV behavior so existing unit tests still pass. New unit tests cover the default, aliases, CGC 9.5 snap, and unpooled per-grader n.
