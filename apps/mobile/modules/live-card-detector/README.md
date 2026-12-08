# Live card detector

On-device live trading-card quad finder. Shared JS contract: `apps/mobile/lib/card-detector/types.ts`.

iOS uses `AVCaptureSession` + `VNDetectRectanglesRequest`. Android uses CameraX Preview + ImageAnalysis (Canny / hull) + ImageCapture.

## Native surface

- `getAvailability()` → `{ available: true, platform: "ios" | "android" }` when linked
- View events: `onObservations` `{ observations: Array<{ corners: CardQuad; confidence }> }`, `onError`
- View prop: `enabled`
- View `takePicture()` → `{ uri, width, height }` full-resolution **uncropped, un-deskewed** JPEG

JS (`processLiveFrame`, aspect, holder, stability, capture policy) stays in `lib/card-detector`.

## Flag (default ON)

Easy off (rebuild required):

```bash
EXPO_PUBLIC_LIVE_CARD_DETECTOR=0
```

Wired into `app/scan.tsx` for both faces. Preview: `/live-capture`.

## Capture invariant

Detection is guidance only. Never crop, warp, or replace the uploaded still. Do not send corner hints to the server. Corner-hint or crop use is a future, gated change. The grade comes only from server-measured data.
