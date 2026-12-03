# Grade-rules changes, 2026-12-02: not-a-card safe fail (notes for the TypeScript port)

Alex, relayed via Chief: "Yes, build the not-a-card safe fail as a new open PR on top of #13".

This drop is the rules side only. No git push, no PR, no merge, no deploy, no Gemini calls. Engineer owns the PR.

Baseline JSON (PR #13 / previous store drop): `grade-rules.json` ff9acbf924837a5e16018b3d96677bc038ca1eda. Incremental diff: `CHANGES-2026-12-02-not-a-card.diff`.

## Files

| File | New blob (full) | Change |
|---|---|---|
| `grade-rules.json` | d529abe12cc05901de7c126d72981495252a146f | Regenerated with `build_rules.py`. Graders are byte-identical to ff9acbf9. Added `findings_schema.is_trading_card`, retake rule `not_a_card`, and algorithm step 1 text. |
| `grade-rules.md` | b93f33fc32066a981d5e15bd7cef4365a37bb7c0 | Findings §3, algorithm §4, retake table §5, new §10 (identity gate) and §11 change note. |
| `rules_engine.py` | a76e41bdccc14a92e5d1bd0647a7510b2f386ed5 | Identity gate runs first in `retake_reasons`. Inclusive `>= 0.80`. `is_trading_card` confidence is included in the grade min. |
| `rules_schema.py` | 7dbefac697f8421cb9b1a7072db0fd716093af25 | Finding definition, `not_a_card` retake (threshold, provenance, `user_message`), algorithm step 1. |
| `test_grade_rules.py` | b97ee24f44005e18df2de1e0f1fba9b004dd5fff | `clean()` sets `is_trading_card: {value: true, confidence: 0.95}`. New `NotACard` class. 50 tests, all passing (43 previous + 7). |
| `rules_common.py` | b086c0aa7a6e37b075f1498257c1499918edfe96 | Unchanged. |
| `rules_sgc.py` | 6acfb31ca299027f492f84d700decf350fda6e73 | Unchanged. |
| `build_rules.py` | 431a18437e9fb4e2d1ebb08812caf3b382f69caa | Unchanged. |

## JSON key paths

- Finding: `findings_schema.is_trading_card` (`type: "{value: bool, confidence: 0-1}"`, `required: true`, plus `definition`). Reported on the findings object as `is_trading_card.value` and `is_trading_card.confidence`.
- Threshold: `retake_rules[id=not_a_card].threshold` = 0.80 (JSON number `0.8`). `status: "assumption"`, `interpretation: true`, `checked_date: "2026-12-02"`. Notes say to calibrate on labeled photos. Boundary is inclusive: `value === true` and `confidence >= 0.80` may grade; `0.79` is a retake.
- Reason code: `retake_rules[id=not_a_card].id` = `"not_a_card"`. Distinct from photo-quality retakes (`holder`, `multi`, blur, glare, and so on). When this gate fires, the engine returns only `["not_a_card"]`.
- Message: `retake_rules[id=not_a_card].user_message` = "This doesn't look like a loose trading card. Please photograph one real card, out of any sleeve, toploader or slab, and not a screen or a printout."

One message covers both "not a trading card" and "take it out of a sleeve, toploader or slab". No PSA branding.

## Real-card goldens

35 existing golden fixtures (PSA, CGC, and SGC) were snapshotted before the change and compared after. **0 diffs.** Every existing golden grade is byte-identical when `is_trading_card` is true at confidence 0.95. PSA, CGC, and SGC grader blocks in the JSON are unchanged.

## What the Engineer must change in the TypeScript port

1. **Replace the bundled JSON** `packages/shared/src/grading/grade-rules.json` with this `grade-rules.json` (blob **d529abe1**). Do not hand-edit it. Keep the `grading-eval/rules/` copy byte-identical.
2. **Zod.** Add required `is_trading_card: { value: boolean, confidence: number }` to the findings schema, same shape as `alteration_suspected` / `design_borderless`. On the retake-rule schema, allow `user_message` (do not strip it). Threshold and provenance fields already exist.
3. **`engine.ts` gate.** At the start of `retakeReasons` / `grade`, before photo-quality, borderless, and centering checks: if `is_trading_card` is missing, `value` is not true, or `confidence <` the JSON threshold (inclusive: `>= 0.80` may grade), return `{ status: "retake", reasons: ["not_a_card"] }` with no grade, no subgrades, and no range. Read the threshold from `retake_rules` (`id === "not_a_card"`), as the Python engine does. Include `is_trading_card.confidence` in the min-confidence used for a graded result (at 0.95 this does not change goldens).
4. **Gemini prompt, schema, and parser.** Add required `is_trading_card` `{value, confidence}` and the definition text (screen / screenshot of a phone, monitor or TV; printout or proxy; any other rectangle that is not a card; a card inside a sleeve, toploader or slab). The model reports what it sees and must never assign a grade or score.
5. **`findingsFromVision` must not default `is_trading_card` to true.** If the model omits it, the engine must retake (`not_a_card`), not treat the photo as a confirmed card. Same class of bug as defaulting `cut`.
6. **Fixtures.** Real-card defaults and goldens must include `is_trading_card: { value: true, confidence: 0.95 }` so existing grades stay identical.
7. **UI message.** On a `not_a_card` retake, show `retake_rules[id=not_a_card].user_message` from the JSON. Do not hardcode a different string, and do not add PSA branding.
