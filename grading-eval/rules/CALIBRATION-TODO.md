# Calibration TODO (PR #27 rounds 4-5, 2026-12-06)

Open gaps and engineer assumptions that need labeled photos or a Grading Lead decision. Each entry
says what is known, the evidence, and the proposed follow-up. Nothing here is built yet.

## 1. Soft glare no longer fires with the 1.5 mm opening (Growlithe)
- `glare_opening` is ON by default (enabled per Alex 2026-12-06): a clipped pixel counts as glare
  only inside a solid bright patch about 3 mm across.
- Gap (Grading Lead): the Growlithe real photo has a soft, low-contrast sheen along the top edge. Few
  of its pixels are fully clipped (V>=250, S<=25), so after the opening nothing is left and
  glare_critical does not fire. With the opening off it fired on all 12 real-photo runs, but mostly
  from print, not reflections.
- Proposed follow-up (not built): instead of a hard retake for soft sheen, widen the reported grade
  range on the affected corners/edges (one severity step each way, as finding_confidence 0.80-0.89
  already does), or add a second, softer glare measure (near-clipped, low-gradient patches) that
  widens the range rather than retaking. Needs labeled photos with and without sheen.

## 2. inksparse_back_light_cream_12pct is a known loss
- Strict must-pass harness (round3/hidden-losses.md): at base this near-blank back on a cream
  background graded (fitted, aspect 0.18%, margin 9.7%); now it gets `precheck_card_not_found`
  ("couldn't find all four edges"). It is too faint to confirm edges, and loosening that risks the
  cream-sheet gate. The one real loss of the 11 strict-harness changes.
- Accepted as a known limitation pending Grading Lead sign-off and Alex's OK. Follow-up: a
  contrast-adaptive edge threshold for cream stock on light surfaces, checked on real photos.

## 3. Card in an opaque sleeve 1.03-1.15x (round 5: sleeve-band rule ON, partial)
- GL sweep (36 opaque synthetics, 1.03-1.18x) on acb9960d: 8 of 18 sleeve images come back confident
  and wrong (sample 1.03/1.06/1.09, crisp 1.03/1.06/1.09/1.12/1.15; IoU 0.946-0.758). Also in the GL
  break set: sample and crisp sleeve1.06 (IoU 0.892). The modern-card sleeves are all not found.
- Sleeve-band rule (grade-rules.json `sleeve_band`, rules_schema.SLEEVE_BAND; ON by default, enabled
  per Alex 2026-12-06; env TENCHECK_SLEEVE_BAND=0/off to turn off): a trusted outline with a uniform
  light band (>=75% of band pixels within 12 of each side's median, sides within 5, mean luma >=200)
  between it and a clean card-shaped quad 1.02-1.16x inside it is not confident and retakes as
  precheck_sleeve_band: "If the card is in a sleeve or holder, take it out. Otherwise, try a darker
  background."
- Measured (118-image GL/real list, flag off vs on, round4/sbcmp.py, 2026-12-06):
  - Newly flagged sleeves: sample 1.06, sample 1.09, crisp 1.12 (+ break sample 1.06): 3 of the 9
    sweep sleeves that were confident. Still confident and wrong with the rule on: sample 1.03,
    crisp 1.03/1.06/1.09/1.15, modern 1.03 (and break crisp 1.06). The earlier offline 12/12 figure
    used extra inner candidates (the second inside-only search); the shipped rule uses only the
    locator's whole-photo candidates.
  - Known gap: 1.03x sleeves (the band is too thin to measure). Follow-up: widen the centering and
    edge-crop ranges a little for any card whose outline has a clean quad inside it at 1.02-1.06x, so
    a sleeve-edge outline cannot give a falsely tight centering score; confirm on real sleeved photos.
  - Zero new flags on Alex's 6 real photos at 1600 and 2400 (12 runs), the 4 E2 fixtures, the
    toploaders (0/18 newly flagged; 5 of 18 were confident before and after) and every strict-harness
    row (identical to flag off).
- False flags (6 of 18 GL dark plain cards, 4 of 18 GL ratio plain cards; 10 total): synthetic
  cards with a flat white border (dark white_ctrl x4, 50_50, 58_42; ratio white 1.08-1.16 x4). A flat
  white border measures like the sleeve band (luma 238 vs 228). Those cards now retake with the sleeve
  copy instead of being located. Before release this needs REAL white- and yellow-bordered card
  photos (flat borders are common on real vintage and sports cards) to confirm the rule does not flag
  them. If it does, raise luma_min or require a thin dark line between the bands, or turn it off.
- The synthetic sleeve/toploader gives precheck_holder signal_count 0, so the holder check does not
  back this up.
- Follow-up: real sleeved-card photos (clear plastic shows the table through the gap, plus a specular
  stripe), then a band-transparency test; or a camera-guide prompt to remove sleeves.

## 4. Held-card cutoff is 1.16x, not the proposed 1.03x cap (round 5 recalibration)
- A ~1.03x cap is not possible: real cards have their own card-shaped nested frames at 1.04-1.13x
  (Growlithe 1.04-1.10, Zorua 1.04-1.11, Kyogre 1.05-1.13, 1600 px real photos, round4/dbg.log). The
  GL dark-border plain cards' windows sit at 1.151-1.157x (round4/r5an.txt).
- Round 5 cause of the plain-card rejections (GL ratio + dark sets, 0a07ffdd):
  1. The pick ran along the card's shadow, 2.5-3.3% off card shape. That switched to the 1.03x
     off-shape cutoff, which then fired on the card itself (1.03x inside) and on its print window.
  2. For the dark set, the 1.15x cutoff sat just under the window at 1.151-1.157x.
- Implemented (card-locator.ts):
  - An off-shape pick (>2%) holding a clean card-shaped quad at most 1.045x smaller (2% slack) adopts
    that quad as the card.
  - The held cutoff is 1.16x. The 1.03x off-shape cutoff stays only when nothing is adopted.
- Results on acb9960d vs 0a07ffdd:
  - GL ratio: 0 -> 12 of 18 confident, IoU 0.997-0.998.
  - GL dark: 11 -> 18 of 18.
  - E2: 4 of 4. Real: 6 of 6, IoU 0.987-0.997.
- Cost:
  - GL ratio 1.20x/1.25x print-window cards (6) are not found. Their windows sit at 1.20/1.25x, which
    is exactly the GL box 1.25 (inner card at 1.255x).
  - crisp sleeve1.15 went from not found to confident-wrong (IoU 0.758): its inner card sits at
    1.151x, the same as the dark windows. Not fixed (round 5): the cutoff cannot go back to 1.15x
    without rejecting the GL dark plain cards again, and the sleeve-band rule does not flag this
    image. Documented gap, same as item 3.
- 1.16x vs 1.157x: the margin between the GL dark-window cards (1.151-1.157x) and the cutoff is
  0.3-0.9%. It is a synthetic-set calibration; it needs real dark-border cards (black or navy
  borders with a card-shaped inner frame) to confirm or move the 1.16x cutoff.

## 5. adv_light_screenshot_2p5x3p5 is not rejected as not_card_like
- Strict harness adv set: expected `precheck_not_card_like`; base passed it (wrong), now it gets
  `precheck_card_not_found`. It is still rejected (never graded), just with the edges copy instead of
  the not-a-card copy. Making it not_card_like needs a screenshot cue (UI chrome, perfectly flat
  colour fields) that does not exist yet; not cheap, so documented only.
