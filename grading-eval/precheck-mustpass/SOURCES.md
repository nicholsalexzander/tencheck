# Precheck must-pass set — sources and licenses

Assembled 2026-12-03, America/Detroit. Synthetic composites are marked `synthetic` in `manifest.csv` notes and license fields.

## Real / third-party images

### T206 Billy Gilbert front (public domain in the US)
- Commons: https://commons.wikimedia.org/wiki/File:Billy_Gilbert,_St._Louis_Cardinals,_baseball_card_portrait.jpg
- LoC: https://www.loc.gov/pictures/item/2008676416/
- License: PD-US (American Tobacco Company, T206 White Borders, 1909–1911). The Commons page notes it might not be public domain outside the US.
- Original file (verified 2026-12-03, America/Detroit): 588×1024 JPEG, 334,413 bytes, SHA-1 `88a4e997a282aaae8ec8e4c76cee29aca71b069e`. SHA-256 is in `manifest.csv`.
- The 2315×4032 upscale is a local Lanczos recreation of the sim upload size. The exact sim JPEG bytes were not available; the precheck runs on decoded pixels. A bicubic recreation also exists at `/workspace/pr21-review/vintage-card/front_bicubic_2315x4032.png` but is not in the manifest (Lanczos and bicubic agreed on the fail).

### Esther Morrison back (CC BY-SA 4.0)
- Commons: https://commons.wikimedia.org/wiki/File:Esther_Morrison_BB_Card_Back.jpg
- License: Creative Commons Attribution-Share Alike 4.0 International, https://creativecommons.org/licenses/by-sa/4.0
- Author: Illinois-ca-oregon. Source: Own work, 26 July 2023.
- Attribution required if redistributed.
- Original file (verified 2026-12-03, America/Detroit): 978×1293 JPEG, 65,581 bytes, SHA-1 `33f42dc1b04e97c88fb934e1be1840f0734b73b9`.
- Front and back are different cards.

## Product / test assets
- `sample-card.png` / `sample-card-back.png`: copies of `apps/mobile/assets/sample-card.png` (and back) from `/workspace/tc-smoke`. TenCheck product assets. Holder false-positive must-pass (scan 9a5f2e64, 2026-12-02 10:09 PM ET).
- `noncard-front.jpg` / `noncard-back.jpg`: copies from `/workspace/tc-smoke`. TenCheck test rejects.

## Synthetic (generated for this set)
- T206 / Esther / modern / ink-sparse composites: original (or generated card) placed at a 12% margin on RGB (40,40,40), (200,200,195), or a deterministic noisy sinusoid pattern matching the 2026-12-03 Python-port study (`place_busy`, seeds 1/2/3/4).
- Modern 2.5×3.5 card: 630×880, labeled "SYNTHETIC / NOT A REAL CARD / PUBLIC-DOMAIN GENERATED". No third-party image.
- Ink-sparse back: almost empty cream stock with one thin print line (CALIBRATION-TODO item).
- 16:9 screen photos: generated 1920×1080 RGB-stripe monitor and moire grid. Not card-shaped; expected to fail `card_like` (16:9 aspect) before `screen_moire` because of check order.
- Official calibration fixtures: `physicalCardPng({ variant })` from `apps/web/src/server/grading/cv/synthetic.ts` at main `d8926d820e44d2e80a1f4416233efa6eb43590ce`. `borderless_full_art` was generated with `left/right/top/bottom = 0` so it is actually borderless (`physicalCardPng` otherwise hardcodes a 55/45/52/48 px print window). `reject_screen` / `reject_screen_grid` are the Engineer screens intended to score grid 0.333 and 0.747 on the real TS. `reject_holder` is the official slab / plastic-holder case.

## Expected column
`expected` is the correct product outcome (must-pass = `pass`, or the reject reason id), not the current-main behavior. On main, T206 tight (~21.0 aspect) and the cream-desk composite are known fails and should show as manifest mismatches until fix #2 lands. Busy-background cases are listed as `pass` but a pass with a high residual does not count as evidence the fitter locked the card.
