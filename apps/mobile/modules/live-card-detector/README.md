# Live card detector

Shared contract: `apps/mobile/lib/card-detector/types.ts` (same file as draft PR #36).

Android in this PR **replaces the unavailable stub** from #36. iOS sources here are copied from `cursor/live-card-detector-237a` @ `f01e3fc4` so this branch is self-contained and does not wait on that merge. After both PRs land, the Android files in `modules/live-card-detector/android` are the drop-in.

## Native surface (must match iOS)

- `getAvailability()` → `{ available: true, platform: "android" }` when this module is linked
- View events: `onObservations` `{ observations: Array<{ corners: CardQuad; confidence }> }`, `onError`
- View prop: `enabled`
- View `takePicture()` → `{ uri, width, height }` full-resolution **uncropped, un-deskewed** JPEG

JS (`processLiveFrame`, aspect, holder, stability) stays in `lib/card-detector` and is reused unchanged.

## Flag (default OFF)

```bash
EXPO_PUBLIC_LIVE_CARD_DETECTOR=1
```

Accepted: `1`, `true`, `yes`, `on` (case-insensitive). Unset is off. Rebuild required (`EXPO_PUBLIC_*` is inlined).

`app/scan.tsx` is not wired. Preview UI lives on the iOS PR (`/live-capture`).

## Capture invariant

Detection is guidance only. Never crop, warp, or replace the uploaded still. The grade comes only from server-measured data.
