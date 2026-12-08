# TenCheck rules engine (hybrid grader)

**Status:** data-driven from the Grading Lead file (`grade-rules/1.0.0`). Not a PSA, CGC, or SGC grade.  
**Rules file:** [`grading-eval/rules/grade-rules.json`](../../grading-eval/rules/grade-rules.json) (bundled copy: `packages/shared/src/grading/grade-rules.json`).  
**Generated date:** see `generated_date` in the JSON (built by `grading-eval/rules/build_rules.py` — do not hand-edit the JSON).  
**Human-readable rules:** [`grading-eval/rules/grade-rules.md`](../../grading-eval/rules/grade-rules.md).  
**Schema version:** `grade-rules/1.0.0`.

The hybrid grader is three stages. **The model never emits a grade.**

1. **Card vision** (OpenCV-style, TypeScript) detects the card, perspective-corrects, measures centering as a larger-side percent, and crops 9 regions per face.
2. **Gemini 3.6 Flash** (fallback **Gemini 3.8 Flash**) sees those crops and returns **findings only** (defect type + severity + confidence + evidence crop ids). A payload with a grade key, company label, `grade_range`, or `most_likely` is treated as a **retake**, not a grade.
3. **Rules engine** (`packages/shared/src/grading/engine.ts`) is a line-faithful port of [`grading-eval/rules/rules_engine.py`](../../grading-eval/rules/rules_engine.py). Golden cases live in [`grading-eval/rules/test_grade_rules.py`](../../grading-eval/rules/test_grade_rules.py) (CI Python eval job) and `packages/shared/src/grading/engine.test.ts`. Output is `{ low, high, confidence }` per company plus limiting-factor reasons. Weakest attribute caps the grade.

When `GEMINI_API_KEY` is unset:

- **Development, test, and Vercel preview** (`VERCEL_ENV=preview`): the deterministic stub (`tencheck-stub-v0`) runs and the preview banner stays up.
- **Production** (`VERCEL_ENV=production`, or `NODE_ENV=production` without `VERCEL_ENV=preview`): grading fails closed with `Grading unavailable: GEMINI_API_KEY is not set.` No grade is invented from image bytes.
- **Anywhere**, including production, `TENCHECK_DEMO_STUB=1` re-enables the stub + preview banner.

No OpenAI path remains.

The engine loads the JSON through a Zod schema (`packages/shared/src/grading/grade-rules.ts`) at import time. Top-level keys: `schema_version`, `generated_date`, `binding_rule`, `status_semantics`, `severity_order`, `diamond_cut_order`, `findings_schema`, `retake_rules`, `graders`, `algorithm`, `disclaimer`. **No PSA / SGC / CGC numeric ceilings are hardcoded in TypeScript.** Replace the Lead-generated JSON (and keep the bundled copy in sync) rather than editing engine numbers.

## Binding product rules

- Only **centering** limits are `status: published`. Every corner, edge, and surface limit is `status: assumption` with `interpretation: true` and the grader's own wording kept as `basis_quote`. The engine surfaces that in `limiting_factors`.
- Below 9, SGC uses PSA defect limits as stand-ins (`proxy_of`). The known quirk where SGC 9 is stricter than 9.5 on corners is preserved, with the warning in the rules file.
- The **0.80** confidence floor per finding is confirmed (`retake_rules.finding_confidence`). Findings between 0.80 and 0.89 are accepted but widen the predicted range by one severity each way (`algorithm.range.certain_confidence` = 0.90). If the range then spans more than one grade (`range_too_wide` threshold 1.0), the engine returns **retake**.
- Photo checks in `retake_rules` apply. OpenCV reads the thresholds from the file: card long side ≥ 1200 px, blur Laplacian ≥ 100 overall and ≥ 60 per corner, glare fraction &lt; 1% with none on a corner or border, plus quad / skew / aspect / framing / native density.
- A suspected alteration returns **`cannot_grade`**, not a grade.
- The engine never fills a missing finding. Missing front or back is `missing_face` → retake. The product envelope still never predicts a 10 without a back photo.

## Findings schema (CV + model)

Centering axes are `front_lr`, `front_tb`, `back_lr`, `back_tb`. Each value is the **larger-side percent** (60 means 60/40) plus `confidence` and `uncertainty_points`. Corners are 4 positions (worst of front/back). Edges are 4 positions (worst of front/back). Surface is a list of `{type, face, severity, count, confidence}`. Enums live in the JSON (`severity_order`, `findings_schema.corners.types`, `edges.types`, `surface.types`).

## Retake rules (from the JSON)

| id | Threshold | Status | Reason (short) |
| --- | --- | --- | --- |
| `resolution` | 1200 px long side | assumption | About 13.5 px/mm (was 1600 / 18 px/mm); the app uploads 2400 px and the card is measured from the full upload. Pending Grading Lead calibration on real photos |
| `native_density` | 13.49 px/mm | assumption | No upscaling a soft original; 1200 / 88.9 = 13.498, floored so both rules agree at exactly 1200 px |
| `blur_global` | 100 Laplacian variance | assumption | Photo too blurry |
| `blur_corner` | 60 | assumption | Every corner crop must be sharp |
| `glare_global` | 0.01 | assumption | Glare hides scratches |
| `glare_critical` | true | assumption | Glare on a corner or border |
| `quad` | residual 2.0 px | assumption | Card outline must be found |
| `skew` | 8° | assumption | Strong keystone biases centering |
| `aspect` | 1.5% vs 63.5×88.9 mm | assumption | Bad rectification |
| `framing` | 2% margin | assumption | Need background around the card |
| `finding_confidence` | 0.80 | assumption | Confirmed hard floor |
| `range_too_wide` | 1.0 grade | assumption | Do not report a guess spanning more than one grade |
| `missing_face` / `missing_finding` | — | assumption | Never fill a gap |
| `holder` / `multi` / `occlusion` | true | assumption | Sleeve, slab, or fingers |

`model_output_invalid` is an extra product retake (Gemini returned a grade or unusable JSON). It is not in the Lead file; the hybrid provider injects it before the engine.

## Algorithm

`combination: weakest_attribute_cap`. Each scale row is a ceiling. The predicted grade is the highest step that centering, corners, edges, surface, and cut all pass. Output per company:

- `low` / `high` — legal steps on that company's scale (PSA has no 9.5; CGC/SGC do, including Pristine)
- `confidence` — min of finding confidences, reduced when the range is a spread or a limiter row is `status: assumption`
- `limiting_factors` — human-readable reasons that quote the binding attribute, whether it is an interpretation, and the grader's `basis_quote`

The product envelope still exposes the rubric PSA-legal `grade_range` (no 9.5) for existing UI. Per-company `{low,high,confidence}` plus `engine_status` (`graded` \| `retake` \| `cannot_grade`) lives on `estimate.company_predictions`.

## Published vs assumption (from the Lead file)

**Only centering sentences that the companies publish are `status: published`.** Corner, edge, and surface numeric bars are TenCheck readings of qualitative prose (`interpretation: true`). Full citations and quotes: [`grading-eval/rules/grade-rules.md`](../../grading-eval/rules/grade-rules.md).

Never use **Gold Label** as a grade. CGC **Perfect 10** is retired (`assignable: false`).

SGC below 9 copies PSA defect limits (`proxy_of`). SGC 9 Mint corners/edges are stricter than 9.5 — that monotonic quirk is intentional and warned in the build.

## Gemini 3.6 Flash (3.8 Flash fallback) — key, model, cost

**Verified primary (2026-12-03):** `gemini-3.6-flash`  
**Verified fallback (2026-12-01):** `gemini-3.8-flash`  
Docs: https://ai.google.dev/gemini-api/docs/models  
Override with `GEMINI_MODEL` / `GEMINI_FALLBACK_MODEL` if Google retires an id. Defaults are `DEFAULT_GEMINI_MODEL` and `DEFAULT_GEMINI_FALLBACK_MODEL` in `packages/shared/src/constants.ts`.

### How to mint a key (do not commit it)

1. Open [Google AI Studio](https://aistudio.google.com/apikey) (this is the Gemini API / AI Studio key, **not** Vertex AI / Google Cloud).
2. Create an API key in an AI Studio project you control.
3. Put it only in `apps/web/.env.local` as `GEMINI_API_KEY=...` (see `.env.example`). Never commit `.env.local`.
4. Optional: `GEMINI_MODEL=gemini-3.6-flash` and `GRADING_PROVIDER=hybrid`.
5. Free tier is enough for dogfood; paid tier is billed per token (below). This repo does not call Gemini from CI.

### Rate limits (free tier, 3.6 Flash)

Official pages defer to the AI Studio UI. Hobby reports around 2026-12: about **5 RPM / 250k TPM / 20 RPD** on free tier. Because 20 requests/day is tight, **one scan = one Gemini request** containing all 18 crops (9 front + 9 back).

### Pricing (paid, intro through 2026-12-31)

From the Gemini API models page: **$0.75 / 1M input tokens**, **$3.75 / 1M output tokens**. Free tier is free of charge within quota.

### Cost per scan (estimate, not an invoice)

18 PNG crops plus the findings prompt. Small crops are typically a few hundred tokens each.

| Piece | Tokens (order of magnitude) | Paid USD |
| --- | --- | --- |
| 18 crops + prompt | ~4k–8k input | ~$0.003–$0.006 |
| Findings JSON | ~0.5k–1.5k output | ~$0.002–$0.006 |
| **Per scan** | | **~$0.005–$0.012** |

Actual `prompt_tokens`, `completion_tokens`, and `cost_usd` are stored on the scan row and on `scan_completed` event props. Production cost-per-scan still needs provider invoices.

## Card vision

OpenCV algorithms (variance of Laplacian, AABB + covariance skew, homography warp, border walk for centering, saturated-blob glare with HSV V≥250 and S≤25) are implemented in TypeScript under `apps/web/src/server/grading/cv/`. `@techstark/opencv-js` was not used: the wasm build is ~8MB, needs a DOM/canvas shim in Node, and fights the Next.js bundler. Names and pipeline match OpenCV so a later swap is localized to that folder. Known gap: `enclosedByObject` (the enclosing-object veto in `card-locator.ts`) has no Python port; `precheck_reference.py` documents that and does not implement it.

**Every photo threshold is read from `retake_rules` by id.** The canonical warp long side is a fixed 1600 px (`CANONICAL_LONG_PX`), not the `resolution` threshold (1200). CV does not early-return a retake for blur/glare/skew; it records `photo_quality` metrics and the engine decides.

Quad residual is measured against the detected card's **straight edge segments**, excluding a standard 1/8" (3.175 mm) rounded-corner arc at each corner. Fitting to the axis-aligned bounding box would score a clean rounded card at ~5.7 px RMS at 1600 px long side and trip the 2 px `quad` / occlusion retake on every real photo.

Centering-axis confidence is `min(border-contrast jumps) / 80`, clamped to 0–1. **The `/80` contrast scale is an uncalibrated assumption** (not a published PSA/CGC/SGC constant). It is not folded into the outline residual; residual is a separate retake rule (`quad` 2.0 px). Tune `/80` against labeled photos before treating centering confidence as calibrated.

## Grading Lead review list (assumptions)

Every `status: "assumption"` row in the JSON still needs a source or a labeled-slab tune. Highest-priority for review:

1. Corner / edge / surface numeric bars for all three companies (only centering is published).
2. SGC below-9 `proxy_of` PSA defect limits, and the SGC 9 vs 9.5 corner monotonic quirk.
3. SGC back centering (`back_max` is null except 10 PRI).
4. CGC TCG centering (sports/non-sports sentences applied to TCG).
5. The 0.80 finding-confidence floor and 0.80–0.89 range-widen behaviour.
6. Photo floors: 1200 px, blur 100 / 60, glare 1% + none on corner/border, skew 8°, aspect 1.5%, framing 2%, native 13.49 px/mm.
7. `range_too_wide` of one whole grade.
8. Missing-face retake (both faces required) vs the older “cap high at 8” stub behaviour.
9. Half-grade defect bars (PSA/SGC rule mode vs CGC explicit steps).
10. Qualifiers (MK, etc.) and alteration → `cannot_grade`.
