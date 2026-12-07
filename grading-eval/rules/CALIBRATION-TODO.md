# Calibration TODO (PR #27 rounds 4-6, 2026-12-06 and 2026-12-07)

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

## 3. Card in an opaque sleeve 1.03-1.15x (round 6: inside-crop search)
- Sleeve-band rule (grade-rules.json `sleeve_band`, rules_schema.SLEEVE_BAND; ON by default, enabled
  per Alex 2026-12-06; env TENCHECK_SLEEVE_BAND=0/off to turn off): a trusted outline with a uniform
  light band (>=75% of band pixels within 12 of each side's median, sides within 5, mean luma >=200)
  between it and a clean card-shaped quad 1.02-1.16x inside it is not confident and retakes as
  precheck_sleeve_band: "If the card is in a sleeve or holder, take it out. Otherwise, try a darker
  background." Candidates come from the whole-photo list and, as of round 6, from a second search on
  a crop inside the outline (same as holdsCardInside). Without that second search, a crisp sleeve's
  card edge is often missing and the sleeve outline stays trusted (card-locator-sleeve-crisp.test.ts
  on sleeve-crisp1p15.jpg fails if the inside search is removed).
- Measured (118-image list, flag off vs on, round7/sb_{off,on}.json, 2026-12-07) after the inside-crop
  search:
  - Newly flagged sleeves: sample 1.06/1.09, crisp 1.06/1.09/1.12/1.15 (6 of 9 sweep sleeves that were
    confident with the flag off), plus both break-set sleeves that were confident (sample and crisp
    1.06). Trusted-wrong sleeves on the sweep (confident, IoU < 0.97) drop from 6 to 3, all 1.03x,
    IoU 0.946-0.957. The earlier offline 12/12 figure used extra inner candidates; these are the
    shipped-rule numbers.
  - **Still trusted, 1.03x sleeves and 1.06x toploaders, IoU 0.946-0.967:** sample sleeve 1.03 (0.946),
    crisp sleeve 1.03 (0.946), modern sleeve 1.03 (0.957); crisp toploader 1.06 (0.954), sample
    toploader 1.06 (0.967); also sample toploader 1.03 (0.946). The 1.03x band is too thin to measure.
    Follow-up: real sleeved and toploader phone photos, then a wider centering/edge-crop range so a
    sleeve-edge outline cannot give a falsely tight centering score.
  - **Sleeve regression vs main:** on main (`4be93d95`) the sweep sleeves were not trusted (whole-photo
    fitted, quad+occlusion retake). At this head a mis-seated card in a sleeve can still get a
    confident outline (the 1.03x cases above, and any sleeved photo the band misses) and then a
    **wrong centering subgrade**, because centering is measured from the sleeve outline, not the
    card. The band reduces that (crisp 1.06/1.09/1.15 now retake instead of grading) but does not
    close it. Follow-up: never grade centering from a sleeve/holder outline; confirm on real photos.
  - **False-flag rate on real white borders is unknown.** The rule flags 10 of 36 GL ratio/dark plain
    synthetic cards with a flat white border (dark white_ctrl x4, 50_50, 58_42; ratio white 1.08-1.16
    x4; luma ~238 vs sleeve ~228), including the standard test card (hybrid and scan-service tests
    turn the flag off in-file). It also flags the real 1958 Topps Jim Brown scan (raw9 wood 1000 and
    1300, precheck_sleeve_band with the flag on; located and confident with the flag off). Until
    there are more real white- and yellow-bordered card photos (flat borders are common on vintage
    and sports cards), the real-world false-flag rate is unknown. If it stays high, raise luma_min or
    require a thin dark line between the bands, or turn the rule off.
  - **All sleeve-band thresholds stay assumptions** until there are real sleeved phone photos (clear
    plastic shows the table through the gap, plus a specular stripe). Zero new flags on Alex's 6 real
    photos at 1600 (list) pending the 1600+2400 official rerun, the 4 E2 fixtures, and the toploaders
    that were already not flagged (0 newly flagged among the ones that stay confident).
- The synthetic sleeve/toploader gives precheck_holder signal_count 0, so the holder check does not
  back this up.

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
  - crisp sleeve1.15 went from not found to confident-wrong (IoU 0.758) at the 1.16x cutoff: its
    inner card sits at 1.151x, the same as the dark windows. The cutoff cannot go back to 1.15x
    without rejecting the GL dark plain cards again. Round 6: the sleeve-band inside-crop search
    now flags this image (precheck_sleeve_band), so it is no longer graded from the sleeve outline.
    See item 3.
- 1.16x vs 1.157x: the margin between the GL dark-window cards (1.151-1.157x) and the cutoff is
  0.3-0.9%. It is a synthetic-set calibration; it needs real dark-border cards (black or navy
  borders with a card-shaped inner frame) to confirm or move the 1.16x cutoff.

## 5. adv_light_screenshot_2p5x3p5 is not rejected as not_card_like
- Strict harness adv set: expected `precheck_not_card_like`; base passed it (wrong), now it gets
  `precheck_card_not_found`. It is still rejected (never graded), just with the edges copy instead of
  the not-a-card copy. Making it not_card_like needs a screenshot cue (UI chrome, perfectly flat
  colour fields) that does not exist yet; not cheap, so documented only.

## 6. enclosedByObject has no Python port (known gap)
- The enclosing-object veto (`enclosedByObject` in card-locator.ts) lives only in TypeScript. It is
  not in `precheck_reference.py` or `rules_precheck.py`. The Python reference documents the gap.
- The veto-only 0.75 floor (`enclosed_veto_floor`, default off via JSON `enabled`) is therefore also
  TypeScript-only. Env `TENCHECK_ENCLOSED_VETO_FLOOR` overrides the JSON flag in both directions.
  Merging and turning the floor on each need owner approval.
