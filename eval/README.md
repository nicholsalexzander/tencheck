# TenCheck grading eval

Scoring harness for the Day 3 test-set work. It compares model predictions to official PSA grades on **team-owned photos** (Alex's own cards) and, later, **user opt-in** labels only.

This tool will not treat PSA cert or population data, eBay, TCGplayer, Reddit, or other gray/forbidden sources as accuracy data. Rows whose `consent_ownership` looks like one of those sources are dropped and listed in the report.

Synthetic fixtures under `tests/fixtures/` are labeled **SYNTHETIC TEST DATA – NOT REAL CARDS**. They exist only so the unit tests can prove the math. Never quote those numbers as accuracy.

Related docs: `../rubric-v0.md`, `../test-set-plan.md`, `photo-protocol.md`.

## What you need

- `data/labels.csv` — one row per card, using the columns in the photo protocol. Leave `psa_grade`, `psa_cert`, and `grade_date` blank until the official result is in. The checked-in file is a header-only template (n = 0).
- A predictions JSONL file, one object per line, keyed by `card_id`. Not required when there are no labels yet.

Python 3.10+ standard library only. No extra packages.

## Predictions JSONL

Preferred compact shape (one line per card):

```json
{
  "card_id": "tc001",
  "model_version": "tencheck-grade-v0",
  "grade": {"low": 8, "high": 9, "confidence": 0.78},
  "subgrades": {
    "centering": {"score": 9, "low": 8.5, "high": 9, "confidence": 0.8, "evidence": "…"},
    "corners":  {"score": 8, "low": 8,   "high": 9, "confidence": 0.7, "evidence": "…"},
    "edges":    {"score": 9, "low": 8,   "high": 9, "confidence": 0.65, "evidence": "…"},
    "surface":  {"score": 9, "low": 8,   "high": 9, "confidence": 0.7, "evidence": "…"}
  },
  "photo_quality": {"checks": [], "summary": "…"},
  "reshoot_required": false,
  "limiting_factor": "corners"
}
```

The harness also accepts rubric-v0 field names (`grade_range`, top-level `confidence`, `limiting_attribute`, `schema_version`, optional `most_likely`) and a `{card_id, prediction: {…}}` wrapper. Lines starting with `#` are comments.

`limiting_factor` / `limiting_attribute` should be one of: `centering`, `corners`, `edges`, `surface`, `photo_quality`, `multiple`, `unknown`.

## Metrics

All rates are printed as `count / n (percent)`. Every report header prints **n**, **data source**, and **date range**.

| Metric | Definition |
|---|---|
| Exact match (midpoint) | `1{(low + high) / 2 = official grade}` |
| Within ±1 | `1{\|midpoint − grade\| ≤ 1}` — still a commercially large miss when 8 vs 9 |
| Range coverage (primary) | Official grade is inside `[low, high]` |
| Mean range width | Average of `(high − low)` |
| Calibration | For each confidence bucket, mean stated confidence vs empirical coverage, plus a simple ECE |
| Reshoot rate | Share of scored cards with `reshoot_required=true` |
| Limiting-factor errors | Exact, ±1, coverage, and mean absolute midpoint error, by `limiting_factor` |
| Confusion matrix | Official grade vs midpoint snapped to the nearest PSA step (ties break downward) |

There is no PSA 9.5. A predicted 9–10 range has midpoint 9.5 and therefore cannot exact-match any official grade.

## Reporting rules

- If **n = 0**, the harness still writes a valid report that says `n = 0` and leaves every metric as `n/a (n = 0)`.
- If **n < 30**, the report prints a prominent **TOO SMALL FOR ANY PUBLIC CLAIM** warning. Do not publish or quote a percentage from it. The internal smoke-check floor is 30; a public headline number needs 300 (see `test-set-plan.md` §7.2).
- If any scored row is synthetic, the report title is the synthetic banner and the body says it is not an accuracy number.
- Headline pre-grade accuracy, when n is large enough, should use `raw_or_graded=raw` only. Slab / already-graded photos are a different domain.

## Commands

From this directory:

```bash
# Official report from the real (currently empty) labels file
python3 eval.py --labels data/labels.csv --out reports/accuracy-2026-11-27.md

# Later, once predictions and grades exist
python3 eval.py --labels data/labels.csv --predictions path/to/predictions.jsonl --out reports/accuracy-YYYY-MM-DD.md

# Unit tests (synthetic fixture only)
python3 -m unittest tests.test_eval
```

The official `reports/` folder is for real labels only. If you point the CLI at `tests/fixtures/`, the file it writes will be clearly marked synthetic — still do not copy that file into `reports/` as an accuracy number.
