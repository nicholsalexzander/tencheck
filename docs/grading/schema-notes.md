# Grading schema notes (preview)

The Grading Lead draft at [`rubric-v0.md`](./rubric-v0.md) is the **API contract**. The stub and the hybrid rules engine return **exactly** that JSON object: `schema_version`, `disclaimer` (rubric wording), `photo_quality` (checks object), `subgrades` (`score` / `low` / `high` / `confidence` / `evidence`), `grade_range`, `confidence`, `reshoot_required`, `limiting_attribute`, plus the optional rubric fields (`most_likely`, `possible_qualifiers`, `ungradable_risk`, `centering_measurements`, `card_identification`, `evidence_summary`). Optional product extensions allowed by the Zod object (still omitted from the rubric JSON Schema) are `retake_reasons`, `limiting_factors`, and `company_predictions` (`{low,high,confidence}` plus `engine_status: graded|retake|cannot_grade` per PSA/SGC/CGC). The Gemini model is findings-only and never fills `grade_range`. The hybrid engine maps findings through [`grading-eval/rules/grade-rules.json`](../../grading-eval/rules/grade-rules.json) (`grade-rules/1.0.0`).

## Product fields that are *not* inside the estimate

Rubric v0 sets `additionalProperties: false`, so these live on the **scan record / API envelope**, not inside the estimate object:

| Product field | Where it lives |
| --- | --- |
| `grade: { low, high, confidence }` | Derived in the UI/API from `grade_range` + top-level `confidence` |
| `limiting_factor` | Alias of `limiting_attribute` on the scan envelope |
| `photo_quality` as a flag list (`glare`, `blur`, `angle`, `sleeve`, `missing_back`) | Derived from failed/degraded `photo_quality.checks` (`holder` → `sleeve`) |
| `model_version` | Scan row + `scan_completed` event props |
| `cost_usd` | Scan row + `scan_completed` event props (0 for the stub; Gemini token estimate for hybrid) |
| `prompt_tokens` / `completion_tokens` | Optional `scan_completed` props when the hybrid provider ran |

User-facing copy on results and share cards uses: **"Not a PSA grade. Not affiliated with PSA or Collectors."** The rubric disclaimer string stays on `estimate.disclaimer`.

## Rules the stub enforces

- Always a range of legal steps; **never 9.5**; confidence **< 1.0**.
- Weakest-attribute combination (rubric §4).
- **A 10 is never predicted without a back photo** (`grade_range.low` and `grade_range.high` cannot be 10 if `missing_back`; high is capped at 8 unless a reshoot is required, matching rubric §6).
- `most_likely` is never shown as a guaranteed grade.
