# Calibration TODO (PR #27 round 4, 2026-12-06)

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

## 3. Card in a sleeve 1.06x is still trusted
- GL break set: the opaque synthetic sleeve 1.06x the card comes back as a confident outline of the
  sleeve (IoU 0.892 vs the card) on the `sample` and `crisp` variants. Pixel for pixel it looks like
  the card's own border around a card-shaped print window, so the locator cannot tell them apart.
- The synthetic toploader/sleeve also gives precheck_holder signal_count 0 (all 9 images), so the
  holder check does not back this up.
- Follow-up: real sleeved-card photos (clear plastic shows the table through the gap and a specular
  stripe), then a band-transparency test; or a camera-guide prompt to remove sleeves.

## 4. Held-card cutoff is 1.15x, not the proposed 1.03x cap
- The Grading Lead proposed capping a trusted encloser at about 1.03x the card. That is not possible:
  real cards have their own card-shaped nested frames (print window, inner frame) at 1.04-1.13x of the
  card edge (Growlithe 1.04-1.10, Zorua 1.04-1.11, Kyogre 1.05-1.13; candidates within 1% of card shape, measured
  on the 1600 px real photos, round4/dbg.log),
  and the cream synthetic card's frame sits at 1.145x. A 1.03x cap made ordinary cards non-confident.
- Implemented instead (card-locator.ts, engineer assumption): a chosen outline is never trusted when it
  holds a clean card-shaped quad (aspect <=1.0%, edges along >=95% of every side, clean corners) 1.15x
  or more smaller; 1.03x when the chosen outline is itself >2% off card shape (a toploader).
- Result on the GL break set: confident-and-wrong 16 -> 2 (only the 1.06x sleeves, entry 3).
  Margin to watch: the cream synthetic frame at 1.145x is close to 1.15x.

## 5. adv_light_screenshot_2p5x3p5 is not rejected as not_card_like
- Strict harness adv set: expected `precheck_not_card_like`; base passed it (wrong), now it gets
  `precheck_card_not_found`. It is still rejected (never graded), just with the edges copy instead of
  the not-a-card copy. Making it not_card_like needs a screenshot cue (UI chrome, perfectly flat
  colour fields) that does not exist yet; not cheap, so documented only.
