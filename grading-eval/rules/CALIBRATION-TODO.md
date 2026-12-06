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

## 3. Card in an opaque sleeve 1.03-1.15x is still trusted (round 5: measured, not separable)
- GL sweep (36 opaque synthetics, 1.03-1.18x) on acb9960d: 8 of 18 sleeve images come back confident
  and wrong (sample 1.03/1.06/1.09, crisp 1.03/1.06/1.09/1.12/1.15; IoU 0.946-0.758). Also in the GL
  break set: sample and crisp sleeve1.06 (IoU 0.892). The modern-card sleeves are all not found.
- Tried (offline, round4/r5band.py, r5band2.txt): "uniform light band on all four sides between the
  outline and a clean card-shaped quad 1.02-1.16x inside it". Band = fraction of pixels within 12 of
  each side's median >=0.75, sides agree within 5, mean luma >=200.
  - Sleeves: flags 12 of 12 at 1.06-1.15x and 0 of 3 at 1.03x (the band is too thin to measure). It
    also flags every toploader at 1.12-1.15x.
  - Plain cards: it also flags 6 of 18 GL dark-set plain cards (white_ctrl x4, 50_50, 58_42). Their
    flat white border measures the same as the sleeve band: fraction 0.89-1.00, luma 238 against the
    sleeve's 228. The 4 white ratio cards are at risk too (white border, luma 238).
  - Not shipped: it would turn confident plain cards non-confident. Scale can't separate them either
    (sleeve inner card 1.03-1.15x; real print windows 1.04-1.13x; GL dark windows 1.151-1.157x).
- The synthetic sleeve/toploader gives precheck_holder signal_count 0, so the holder check doesn't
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
    1.151x, the same as the dark windows.

## 5. adv_light_screenshot_2p5x3p5 is not rejected as not_card_like
- Strict harness adv set: expected `precheck_not_card_like`; base passed it (wrong), now it gets
  `precheck_card_not_found`. It is still rejected (never graded), just with the edges copy instead of
  the not-a-card copy. Making it not_card_like needs a screenshot cue (UI chrome, perfectly flat
  colour fields) that does not exist yet; not cheap, so documented only.
