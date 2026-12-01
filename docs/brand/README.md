# TenCheck brand — Slab Ten

Chosen Nightvault mark. A face-on graded slab, mint label bar, tick, and a hero **10**.

## Swap files

Replace these three, then run `python3 apps/mobile/scripts/compose-splash.py`:

| File | Role |
| --- | --- |
| `apps/mobile/assets/icon.png` | iOS / favicon · **1024×1024 RGB, no alpha** |
| `apps/mobile/assets/adaptive-icon.png` | Android adaptive **foreground** · 1024×1024 RGBA, mark only, 66/108 safe-zone padding |
| `apps/mobile/assets/brand/mark.png` | Splash compositing source (opaque Slab Ten is fine) |

Android adaptive **background** is navy `#070B18` in `app.json` (`android.adaptiveIcon.backgroundColor`).

Vector source: `apps/mobile/assets/brand/slab-ten.svg` (from option 1 / Slab Ten). Horizontal lockup: `apps/mobile/assets/brand/lockup.png`.

## In-app

`apps/mobile/components/brand.tsx` draws the mark with `react-native-svg` (`SlabTenMark`, `Wordmark`). Used on home header, paywall, onboarding. Native splash is `assets/splash.png` (`resizeMode: cover`).

## Compose

```bash
python3 apps/mobile/scripts/compose-splash.py
```

Writes `adaptive-icon.png` and a full-bleed `splash.png` (1284×2778, aurora + slab + TenCheck wordmark + letter-spaced `AI CARD PRE-GRADER` tagline at 44px).
