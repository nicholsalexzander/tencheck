# Grade-rules changes, 2026-12-02: holder margin (notes for the TypeScript port)

Engineer ran the seven `must_not_reject` fixtures from PR #15. All seven passed, but `double_outline` fired on every real-card fixture (`signal_count` 1). One more spurious signal (for example edge glare read as `edge_specular_bands`) would have false-rejected a loose card as `precheck_holder`.

The cause, confirmed on the Python reference with those fixtures (and on our bordered-rectangle synthetic): the old profile search accepted a second ridge *inward* of the fitted card quad — the printed border's inner frame, or the art box. Typical pair was about t = −16 px (inner print) with t ≈ 0 (card edge).

This drop is the rules side only. No git push, no PR, no merge, no deploy, no Gemini calls.

Baseline JSON: `grade-rules.json` f21d5b021135f72c207b01a015942663b0357f78. Incremental diff: `CHANGES-2026-12-02-holder-margin.diff`.

`screen_moire` is unchanged. Engineer's screen fixtures already fail with good margin (`reject_screen` grid 0.333, `reject_screen_grid` 0.747; our port of the same generators scores 0.443 and 0.797 and still fails).

## Files

| File | New blob (full) | Change |
|---|---|---|
| `grade-rules.json` | 6af243fbe0fa0f758131a708f14667ab22bf2ed6 | Regenerated with `build_rules.py`. Graders are unchanged. `holder_plastic` measurement, threshold object, fail rule, and notes updated. |
| `grade-rules.md` | ec003156fbdb627b620e82247fd9fca76e7a586c | §12 holder definition; new §14 change note. |
| `rules_precheck.py` | e189cc36edbd1503feb49e5e19b77fa30c5de45a | Tightened `holder_plastic` definition, assumption-tagged threshold object, `require_outer_or_label` fail rule. |
| `precheck_reference.py` | 097c5aa3a96511e6c0b422c629a44b3e5b6e0271 | Outward-only double outline, uniform gap, clear-plastic band test, peak floor, median band energy. |
| `test_grade_rules.py` | 53172a6c04dd72c3c99b74d51df862950aa8b10c | Threshold object assertions; `double_outline` + `edge_specular_bands` must not fail. |
| `test_precheck_reference.py` | 7181bc30a869e55b3bfbd2aa7d0bcbfee300b4bf | Printed inner border is not `double_outline`; real card plus edge glare stays under the holder threshold. |
| `rules_engine.py` | fd696c6b868414294384459f064ca25734165da0 | Unchanged. |
| `rules_schema.py` | 18fcde3019af450481676e81c5b3cd963f7d0936 | Unchanged. |
| `build_rules.py` | 1dd06ccb4a2efc455c8130b97ab5f392b2c0112b | Unchanged. |

Full suite: **72 tests, all passing** (69 previous + 3 new). 35 real-card goldens: **0 diffs** (byte-identical).

## What changed in the holder definition

The fitted card quad is the **inner** contour (the card). A contour **inside** the card is never a holder edge.

`double_outline` is true only if, on at least `min_sides` (3) of 4 sides, at least half the samples have:

- the strongest gradient peak at the card edge (`|t| <= inner_peak_abs_frac * min_side`)
- the strongest peak **outside** the quad with `t` in `[gap_frac_min, gap_frac_max] * min_side`
- a roughly uniform gap (per-side std and, across sides, drop the largest gap so a wider slab-label side is allowed, then std `<= gap_std_max_frac * min_side`)
- a band between the two with low print energy and low colorfulness (clear or neutral plastic, not printed art)

`rigid_outer_edge` uses the same outward gap range and the same band test.

Fail if `signal_count >= min_signals` **and** at least one of `rigid_outer_edge` or `slab_label` is true (`require_outer_or_label`). Adopted because it is sound: a real slab or toploader almost always shows a rigid outer edge and/or a label, and `double_outline` plus `edge_specular_bands` alone must not fail a loose card. Missing a rare holder that only trips those two is acceptable (Gemini `is_trading_card` still backs this up; policy: a false reject of a real card is worse than a missed non-card).

## Thresholds (all uncalibrated TenCheck assumptions)

Stored as a flat numeric object on `cv_prechecks.checks[id=holder_plastic].threshold` so the existing TS zod union `number | record<string, number>` still parses. `require_outer_or_label` is `1` (true).

| Key | Value | Justification |
|---|---|---|
| `min_signals` | 2 | Unchanged. One glare, shadow, or straight edge must not fail a loose card. |
| `require_outer_or_label` | 1 | See above. |
| `inner_peak_abs_frac` | 0.01 | ~0.63 mm / ~3.7 px at a 512 long side. Lets the card-edge peak sit a little off t=0 from anti-aliasing, too small to reach a printed inner frame (~0.04 of min_side on the must_not_reject fixtures). |
| `gap_frac_min` | 0.018 | ~1.14 mm on a 63.5 mm short side. Just above 1 mm, so a hairline or double-pixel halo does not count and a tight toploader rim does. |
| `gap_frac_max` | 0.25 | ~15.9 mm. Covers typical slab side and bottom margins. A larger top-label gap is dropped by the 3-of-4 / drop-largest rule. |
| `gap_std_max_frac` | 0.04 | ~2.5 mm. Allows pocket slop and slight tilt, not an irregular art-box gap. |
| `min_sides` | 3 | Same conservative rule as before. |
| `band_print_energy_max` | 12.0 | Median abs 3x3 Laplacian on the unwrapped band (edges trimmed 15%). Median so a thin specular line is not treated as print. 12.0 sits above a toploader rim that includes a bright specular stripe (Engineer's `reject_holder` sides measure about 3–9) and below typical textured print (interiors about 8–142; etched foil much higher). A clear or flat rim with only a thin highlight has a median near 0. |
| `band_colorfulness_max` | 15.0 | Raw Hasler–Süsstrunk (no 512 resize). Neutral plastic or table is ~0–5; cream-stock ink is ~13–18; colorful art is higher. 15 lets a slightly warm plastic rim through and rejects colorful print in the band. |
| `peak_grad_min` | 4.0 | Below a typical printed card-edge step (~5–7) and far below a holder-outer step (~100). Ignores ~0 numerical ripples in a flat background that would otherwise pair with the card edge and look like a clear-plastic band. |

A band-vs-background color-distance test was considered and not adopted as a hard gate: some real molded rims (and the holder synthetics) are opaque gray, not table-colored.

## Per-fixture holder signals, before and after

Python reference, Engineer's PR #15 `physicalCardPng` generators (known geometric card quad). Before: every real card had `signals: [double_outline]`, `signal_count` 1, and still passed only because a second signal was required. After:

| Fixture | Before | After | Result |
|---|---|---|---|
| holo_foil | double_outline (1) | none (0) | pass |
| borderless_full_art | double_outline (1) | none (0) | pass |
| dark_border | double_outline (1) | none (0) | pass |
| glare | double_outline (1) | none (0) | pass |
| tilt | double_outline (1) | none (0) | pass |
| cream_vintage | double_outline (1) | none (0) | pass |
| etched_foil | double_outline (1) | none (0) | pass |
| reject_screen | double_outline (1), grid 0.443 | none (0), grid 0.443 | still `precheck_screen` |
| reject_screen_grid | double_outline (1), grid 0.797 | none (0), grid 0.797 | still `precheck_screen` |
| reject_holder | rigid_outer_edge + double_outline + edge_specular_bands (3) | rigid_outer_edge + edge_specular_bands (2) | still `precheck_holder` |

The smaller `double_frame_with_edge_highlights` synthetic still has both `double_outline` and `rigid_outer_edge` and still fails. New synthetics: a printed inner border frame alone is not `double_outline`; a real card plus long edge glare may fire `edge_specular_bands` but stays under the holder threshold (`require_outer_or_label`, and `double_outline` is false).

## What Engineer must change (port of this drop)

Do not start from a new PR unless asked. Port onto the TypeScript side of #15:

1. **Replace both bundled `grade-rules.json` copies** with blob **6af243fbe0fa0f758131a708f14667ab22bf2ed6**. Do not hand-edit them. Keep the `grading-eval/rules/` copy byte-identical.
2. **`holderPlasticFails` / `firstFailingReason`.** `threshold` is now a flat numeric object, not `2`. Read `min_signals` and `require_outer_or_label` (non-zero = true). Fail only if `signal_count >= min_signals` **and** (`rigid_outer_edge` or `slab_label`). Today's `typeof check.threshold === "number" ? check.threshold : 2` would keep the min-signals behavior by accident and would **not** apply `require_outer_or_label`. Zod `z.union([z.number(), z.record(z.string(), z.number())])` already accepts this object; no nested objects were added.
3. **Measurement parity.** Port the new `precheck_reference.py` holder logic: outward-only pair (strongest card-edge peak + strongest outward peak in the gap range), `peak_grad_min`, gap min/max/std and 3-of-4 with drop-largest, unwrapped-band median Laplacian and raw colorfulness, same tests on `rigid_outer_edge`. Read those numbers from the JSON threshold object, do not hardcode them. `screen_moire` and `card_like` are unchanged. `engine.ts` grading is unchanged.
4. **Synthetics.** Port the two new cases: printed inner border frame alone is not `double_outline`; real card plus edge glare stays under the holder threshold. Existing holder synthetic must still fail. Re-run the seven must_not_reject fixtures; `double_outline` must no longer fire on them.
5. **UI.** Same messages; `user_message` for `precheck_holder` is unchanged.

No push, PR comment, merge, deploy, or Gemini calls from this drop.
