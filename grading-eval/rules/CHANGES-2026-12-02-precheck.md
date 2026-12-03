# Grade-rules changes, 2026-12-02: CV pre-checks (notes for the TypeScript port)

Alex, relayed via Chief: "Can we do all bullets but that?" This approves three free, deterministic CV pre-checks with no ML model. They run on the photo before any Gemini call. A failure is a retake with no grade, and Gemini is skipped. Gemini's `is_trading_card` gate (json d529abe1) stays as the backup, after the pre-checks and before grading.

This drop is the rules side only. No git push, no PR, no merge, no deploy, no Gemini calls. Engineer owns the follow-up on PR #15 (head 7a414273).

Baseline JSON: `grade-rules.json` d529abe12cc05901de7c126d72981495252a146f. Incremental diff: `CHANGES-2026-12-02-precheck.diff`.

Policy, also in the JSON: a false reject of a real card is worse than a missed non-card, because Gemini still backs this up. Thresholds are labeled, uncalibrated TenCheck assumptions (`status: assumption`, `interpretation: true`, `checked_date: 2026-12-02`) and lean toward letting photos through. Calibrate on labeled photos.

## Files

| File | New blob (full) | Change |
|---|---|---|
| `grade-rules.json` | f21d5b021135f72c207b01a015942663b0357f78 | Regenerated with `build_rules.py`. Graders are byte-identical to d529abe1. Added top-level `cv_prechecks`; documented `findings_schema.precheck`; algorithm step 1 now starts with the pre-checks. |
| `grade-rules.md` | 0cee437372caea28f45f769f3cc21686444866e7 | Algorithm §4, findings §3, new §12 and §13 change note. |
| `rules_engine.py` | fd696c6b868414294384459f064ca25734165da0 | `retake_reasons` runs `first_failing_reason` first (fail closed if the block is missing). |
| `rules_schema.py` | 18fcde3019af450481676e81c5b3cd963f7d0936 | `findings_schema.precheck` and algorithm step 1. |
| `rules_precheck.py` | 15471cc4dc78ec4b66cd06b60de197a73583c6b7 | **New.** Shipping `cv_prechecks` object and numpy-free pass/fail helpers. |
| `precheck_reference.py` | 4a877b92b0f9f9380ec36dd808118fde0e40d535 | **New.** Uncalibrated reference implementations. Web and mobile must match these numbers. |
| `test_grade_rules.py` | 5dd8b0177a3d26651c4a267462bae23eab52ad6e | `clean()` includes passing `precheck` measurements. New `CvPrecheck` class. |
| `test_precheck_reference.py` | 5ad9f69eeb14fe94f50b906749d930d060b814d2 | **New.** Synthetic-image tests (numpy + Pillow). |
| `build_rules.py` | 1dd06ccb4a2efc455c8130b97ab5f392b2c0112b | Emits `cv_prechecks`. |

Full suite: **69 tests, all passing** (50 previous + 10 `CvPrecheck` + 9 synthetic; one prior test file grew from 50 to 60, plus 9 reference tests).

## JSON key paths

- Section: `cv_prechecks` (`skip_vision_call_on_fail: true`, `order`, `normalization`, `policy`, `input`, `missing_block`, `checks`, `must_not_reject`)
- Checks: `cv_prechecks.checks[]` with `id`, `measurement`, `threshold`, `direction`, `reason_id`, `user_message`, plus provenance
- Findings input: `findings.precheck.card_like` / `.screen_moire` / `.holder_plastic`
- Missing block: `cv_prechecks.missing_block.reason_id` = `"precheck_missing"`, `behavior: "fail_closed"`, plus `user_message`

## Thresholds, directions, and messages

**card_like** — reason `precheck_not_card_like`. Direction `fail_if`: `quad_detected` is false, OR `aspect_error_pct` > 20.0 (equal still passes), OR (`print_energy` < 1.5 AND `colorfulness` < 3.0).
Message: "This doesn't look like a trading card. Please photograph one real card on a plain background."
20% aspect is loose (perspective). Print/color floors are an OR so cream stock and dark-border art can still pass. Tight 1.5% aspect and 2.0 px quad residual stay in `retake_rules` for the later photo-quality pass; they are not card_like limits.

**screen_moire** — reason `precheck_screen`. Direction `greater_than`: fail if `grid_score` > 0.06 (equal still passes).
Message: "This looks like a photo of a screen. Please photograph the real card, not a phone or computer display."
0.06 is well above real cards / holo overlays (typically < 0.01) and well below a clear 2D grid (typically > 0.12). 1D foil scores 0.

**holder_plastic** — reason `precheck_holder`. Direction `greater_than_or_equal`: fail if `signal_count` >= 2.
Message: "Please take the card out of any slab or toploader and photograph the card itself."
Signals: continuous outer rigid edge, double outline (inner card edge + outer holder edge), edge specular bands, optional slab label. A bright spot or glare alone must never fail.

**precheck_missing** message: "We couldn't check the photo before grading. Please try taking the picture again."

## must_not_reject

`cv_prechecks.must_not_reject[].case`:
- `holo_foil` — ignore FFT disk r<16; 1D foil has no orthogonal companion
- `borderless_or_full_art` — no border required; shape + print or color
- `dark_or_black_borders` — texture/color measured on the inset interior
- `glare_or_hotspots` — two-signal rule; a compact spot is not a band
- `slight_perspective_tilt` — 20% aspect allowance
- `off_white_or_cream_vintage_stock` — may pass on print_energy alone
- `textured_or_etched_foil` — 1D peaks score 0

## Real-card goldens

35 existing golden fixtures (PSA, CGC, SGC) were compared after adding passing `findings.precheck` measurements. **0 diffs.** Grader blocks in the JSON are unchanged vs d529abe1.

## What Engineer must change on PR #15 (head 7a414273)

1. **Replace both bundled JSON copies** with blob **f21d5b02**. Do not hand-edit them. Keep the `grading-eval/rules/` copy byte-identical.
2. **Zod.** Add a `cv_prechecks` object: `skip_vision_call_on_fail`, `checks[]` (`id`, `measurement`, `threshold` as number-or-object, `direction`, `reason_id`, `user_message`, provenance), `must_not_reject[]`, `missing_block`, `normalization`, `order`. Add `findings.precheck` (not part of the Gemini findings schema). Allow the new reason ids. Do not strip `user_message`.
3. **Where the checks run.** On web and mobile, run the three pre-checks on the photo **before the Gemini request**. If any fails (or the block cannot be computed), return `{status:"retake", reasons:[that reason]}` with no grade, skip Gemini (`skip_vision_call_on_fail`). Then, and only then, run the existing `is_trading_card` gate, then photo-quality / borderless / centering, then grading. If a pre-check fails, return only that reason.
4. **Identical measurements.** Port `precheck_reference.py` faithfully: Rec.601 luma weights, area-average resize to long edge 512 (and holder scale so the fitted-quad long side is 512), Laplacian kernel, Hasler–Süsstrunk colorfulness, Hann window, unnormalized `fft2` + `fftshift`, annulus and half-plane, 3x3 concentration `grid_score`, holder signals (double outline, rigid outer edge, specular bands, slab label). Do not substitute a different resize (no implicit Canvas/skia bilinear) for the official score. Add the same synthetic tests.
5. **`card-vision.ts` and `retakeNum`.** Do **not** invent a second, conflicting aspect or quad threshold for `card_like`. Keep `retakeNum("quad"|"aspect"|"framing"|"occlusion")` for the existing photo-quality / shape pass that runs *after* the pre-checks (tight 2.0 px residual, 1.5% aspect, framing, occlusion). Add new measurements for `card_like` (quad_detected + 20% aspect + print/color), `screen_moire`, and `holder_plastic` from `cv_prechecks`. `photoShapeRetakeReasons` can stay for the later pass; it must not run in place of, or with tighter limits than, `card_like` before Gemini. Holder detection must include the double-outline signal, not only plastic edges and specular reflection, and must require two signals.
6. **Fail closed.** If pre-check measurements cannot be produced, return `precheck_missing`. Do not default `findings.precheck` to a passing object (same class of bug as defaulting `is_trading_card` to true).
7. **Fixtures.** Real-card defaults include the passing `PASSING_PRECHECK` values from `rules_precheck.py` so existing goldens stay identical.
8. **UI.** On these retakes, show the matching `user_message` from `cv_prechecks.checks[]` or `missing_block`. Do not hardcode PSA-branded copy.
