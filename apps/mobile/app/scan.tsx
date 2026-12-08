import {
  FRIENDLY_PHOTO_TOO_SMALL,
  LIVE_CAPTURE_TIPS,
  PREVIEW_GRADE_LABEL,
  SCAN_SURFACE_HINT,
  uploadPixelsTooSmall,
  type CaptureMetaFace,
  type GraderId,
} from "@tencheck/shared";
import { CameraView, useCameraPermissions } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Aurora, Glass } from "../components/Aurora";
import { CardFrame } from "../components/CardFrame";
import { CardQuadOverlay } from "../components/CardQuadOverlay";
import { GraderPicker } from "../components/GraderPicker";
import { Icon } from "../components/icons";
import { Button, PreviewChip } from "../components/ui";
import { LiveCardDetectorView } from "../modules/live-card-detector";
import { shouldAutoCapture } from "../lib/card-detector/stability";
import { useLiveCardFinder } from "../lib/card-detector/use-live-card-finder";
import {
  confirmScanPhotoTap,
  emptyCapture,
  retakeCapturedPhoto,
  reviewCapturedPhoto,
} from "../lib/capture";
import { SAMPLE_CARD, SAMPLE_CARD_BACK } from "../lib/fixtures";
import { tapMedium, tapSuccess } from "../lib/haptics";
import { useNightvaultInsets } from "../lib/insets";
import { libraryPickerOptions, sizeFromPickerAsset } from "../lib/library-picker";
import {
  AUTO_SNAP_AFTER_FINDER_FALLBACK,
  NATIVE_STILL_FALLBACK_MESSAGE,
  captureStillWithNativeFallback,
  logNativeStillFailure,
  nativeFinderRuntimeFallback,
  nativeStillFailedState,
} from "../lib/scan-native-still";
import { newId } from "../lib/ids";
import { getDefaultGrader, setPreferredGrader, setScanDraft } from "../lib/scan";
import { capturePreviewSource, shouldUseBundledSampleShutter } from "../lib/scan-photos";
import { useShotMode } from "../lib/shot";
import {
  cameraPreviewSize,
  cameraPreviewTop,
  captureFrameWidth,
  choosePictureSize,
  liveDetectorPictureSize,
  logCapturePhotoSize,
  logLiveCardDetectorFocus,
  logPictureSizeChoice,
} from "../lib/capture-frame";
import { buildCaptureMetaFace, captureSourceFrom } from "../lib/capture-meta";
import { CARD_ASPECT, color, fontFamily } from "../lib/theme";

const GUIDES = ["centering", "corners", "edges", "surface"] as const;
const GUIDE_TIPS: Record<(typeof GUIDES)[number], string> = {
  centering: "Square to the card. Shoot from directly above.",
  corners: "Keep all four corners inside the mint brackets.",
  edges: "Edges in frame — out of the sleeve.",
  surface: "Kill the glare. Tilt the phone slightly away from overhead lights.",
};

export default function ScanScreen() {
  const router = useRouter();
  const shot = useShotMode();
  const insets = useNightvaultInsets();
  const { width, height } = useWindowDimensions();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [cap, setCap] = useState(emptyCapture);
  const { side, frontUri, backUri, reviewUri } = cap;
  const finder = useLiveCardFinder({
    resetKey: `${side}:${reviewUri ? "review" : "live"}`,
    enabled: !shot && !reviewUri,
  });
  const [tipIndex, setTipIndex] = useState(0);
  const [guideIndex, setGuideIndex] = useState(0);
  const [grader, setGrader] = useState<GraderId>("PSA");
  const [pictureSize, setPictureSize] = useState<string | undefined>();
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [usePhotoLocked, setUsePhotoLocked] = useState(false);
  const usePhotoLock = useRef(false);
  const sizesRef = useRef<Record<string, { width: number; height: number }>>({});
  const pictureSizeRef = useRef<{ chosen?: string; available: string[] }>({ available: [] });
  const capturingRef = useRef(false);
  const focusLogRef = useRef<Parameters<typeof logLiveCardDetectorFocus>[0] | null>(null);
  const pendingMetaRef = useRef<CaptureMetaFace | null>(null);
  const confirmedMetaRef = useRef<{ front?: CaptureMetaFace; back?: CaptureMetaFace }>({});
  // False on remount / a new scan. Stays true for the rest of this visit so we
  // do not retry a crashing native still on the back face.
  const [nativeStillFailed, setNativeStillFailed] = useState(() => nativeStillFailedState("scan_start"));

  function rememberSize(uri: string, width?: number | null, height?: number | null) {
    if (width && height) sizesRef.current[uri] = { width, height };
  }

  useEffect(() => {
    void getDefaultGrader().then(setGrader);
  }, []);

  function pickGrader(next: GraderId) {
    setGrader(next);
    void setPreferredGrader(next);
  }

  useEffect(() => {
    if (shot) {
      setGuideIndex(1);
      return;
    }
    const id = setInterval(() => {
      setTipIndex((i) => (i + 1) % LIVE_CAPTURE_TIPS.length);
      setGuideIndex((i) => (i + 1) % GUIDES.length);
    }, 2600);
    return () => clearInterval(id);
  }, [shot]);

  const liveCamera = Boolean(permission?.granted) && Platform.OS !== "web" && !shot && !reviewUri;
  const finderLive = finder.live && liveCamera && !nativeStillFailed;
  const guide = GUIDES[guideIndex] ?? "corners";
  const glareTip = GUIDE_TIPS[guide] ?? GUIDE_TIPS.surface;

  /**
   * Ingest a still into the existing review path. The JPEG must stay the full
   * uncropped, un-deskewed original — same 1800×2400 guard as expo-camera.
   *
   * Corner-hint or crop of this photo is a future, gated change. Do not attach
   * detector corners to the draft or the upload; the server finds edges itself.
   *
   * If the native finder still throws or returns empty, log it, tell the user,
   * and switch to expo-camera. Do not auto-snap; wait for a tap.
   */
  function rememberCaptureMeta(meta: CaptureMetaFace) {
    pendingMetaRef.current = meta;
  }

  function ingestCapturedStill(input: { uri: string; width?: number; height?: number }): boolean {
    const refused = uploadPixelsTooSmall(input.width, input.height);
    logCapturePhotoSize({
      stage: "raw",
      face: side,
      pictureSize: pictureSizeRef.current.chosen,
      availablePictureSizes: pictureSizeRef.current.available,
      width: input.width,
      height: input.height,
      refused,
    });
    if (refused) {
      pendingMetaRef.current = null;
      setCaptureError(
        `${FRIENDLY_PHOTO_TOO_SMALL} (${input.width ?? "?"}×${input.height ?? "?"})`,
      );
      return false;
    }
    setCaptureError(null);
    rememberSize(input.uri, input.width, input.height);
    setCap((s) => reviewCapturedPhoto(s, input.uri));
    return true;
  }

  async function capture(trigger: "auto" | "manual" = "manual") {
    await tapMedium();
    if (shouldUseBundledSampleShutter({ shot, liveCamera })) {
      const src = Image.resolveAssetSource(side === "front" ? SAMPLE_CARD : SAMPLE_CARD_BACK);
      if (!src?.uri) return;
      rememberSize(src.uri, src.width, src.height);
      rememberCaptureMeta(
        buildCaptureMetaFace({
          source: captureSourceFrom({ trigger, finderLive: false }),
          photo: { width: src.width, height: src.height },
        }),
      );
      setCap((s) => reviewCapturedPhoto(s, src.uri));
      return;
    }
    if (!liveCamera) return;
    if (capturingRef.current) return;
    capturingRef.current = true;
    try {
      const result = await captureStillWithNativeFallback({
        nativeTakePicture: finderLive ? () => finder.takePicture() : undefined,
        expoTakePicture: async (options) => {
          const shotPic = await camera.current?.takePictureAsync(options);
          if (!shotPic?.uri) return null;
          return { uri: shotPic.uri, width: shotPic.width, height: shotPic.height };
        },
      });
      if (result.usedFallback) {
        setNativeStillFailed(nativeStillFailedState("finder_failed"));
        if (result.userMessage) setCaptureError(result.userMessage);
        capturingRef.current = false;
        return;
      }
      if (result.userMessage) setCaptureError(result.userMessage);
      if (!result.still?.uri) {
        setCaptureError(result.userMessage ?? NATIVE_STILL_FALLBACK_MESSAGE);
        setNativeStillFailed(nativeStillFailedState("finder_failed"));
        capturingRef.current = false;
        return;
      }
      rememberCaptureMeta(
        buildCaptureMetaFace({
          source: captureSourceFrom({ trigger, finderLive }),
          detection: finderLive ? finder.detection : null,
          focus: focusLogRef.current,
          preview: cameraPreviewSize(width),
          photo: { width: result.still.width, height: result.still.height },
        }),
      );
      if (!ingestCapturedStill(result.still)) {
        capturingRef.current = false;
      }
    } catch {
      capturingRef.current = false;
    }
  }

  async function pickFromLibrary() {
    await tapMedium();
    if (Platform.OS !== "web") {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) return;
    }
    const result = await ImagePicker.launchImageLibraryAsync(libraryPickerOptions());
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const sized = sizeFromPickerAsset(asset);
    const refused = uploadPixelsTooSmall(sized.width, sized.height);
    logCapturePhotoSize({
      stage: "raw",
      face: side,
      pictureSize: pictureSizeRef.current.chosen,
      availablePictureSizes: pictureSizeRef.current.available,
      width: sized.width,
      height: sized.height,
      refused,
    });
    if (refused) {
      pendingMetaRef.current = null;
      setCaptureError(
        `${FRIENDLY_PHOTO_TOO_SMALL} (${sized.width ?? "?"}×${sized.height ?? "?"})`,
      );
      return;
    }
    setCaptureError(null);
    rememberSize(sized.uri, sized.width, sized.height);
    rememberCaptureMeta(
      buildCaptureMetaFace({
        source: "library",
        photo: { width: sized.width, height: sized.height },
      }),
    );
    setCap((s) => reviewCapturedPhoto(s, sized.uri));
  }

  function confirm() {
    const next = confirmScanPhotoTap({ locked: usePhotoLock.current, cap });
    if (!next.accepted) return;
    void tapSuccess();
    usePhotoLock.current = next.locked;
    if (next.locked) setUsePhotoLocked(true);
    setCap(next.state);
    if (pendingMetaRef.current) {
      if (next.draft) confirmedMetaRef.current.back = pendingMetaRef.current;
      else confirmedMetaRef.current.front = pendingMetaRef.current;
      pendingMetaRef.current = null;
    }
    if (!next.draft) return;
    const front = next.draft.frontUri;
    const back = next.draft.backUri;
    setScanDraft({
      id: newId("dft"),
      frontUri: front,
      backUri: back,
      frontWidth: sizesRef.current[front]?.width,
      frontHeight: sizesRef.current[front]?.height,
      backWidth: sizesRef.current[back]?.width,
      backHeight: sizesRef.current[back]?.height,
      pictureSize: pictureSizeRef.current.chosen,
      availablePictureSizes: pictureSizeRef.current.available,
      captureMetaFront: confirmedMetaRef.current.front,
      captureMetaBack: confirmedMetaRef.current.back,
      grader,
    });
    router.replace("/grading");
  }

  const displayUri = reviewUri ?? (side === "front" ? frontUri : backUri);
  const frameImage = capturePreviewSource({
    displayUri,
    shot,
    side,
    sample: { front: SAMPLE_CARD, back: SAMPLE_CARD_BACK },
  });

  const topPad = insets.top;
  const bottomPad = insets.bottom;
  const preview = cameraPreviewSize(width);
  const previewTop = cameraPreviewTop(height, preview.height);
  const frameWidth = captureFrameWidth({
    previewWidth: preview.width,
    previewHeight: preview.height,
    cardAspect: CARD_ASPECT,
  });

  async function onCameraReady() {
    try {
      const sizes = (await camera.current?.getAvailablePictureSizesAsync()) ?? [];
      const best = sizes.length ? choosePictureSize(sizes, Platform.OS) : undefined;
      pictureSizeRef.current = { chosen: best, available: sizes };
      logPictureSizeChoice({ platform: Platform.OS, available: sizes, chosen: best });
      setPictureSize(best);
    } catch {
      /* pictureSize is optional; omit it so iOS uses the default Photo preset */
    }
    if (AUTO_SNAP_AFTER_FINDER_FALLBACK) {
      void capture();
    }
  }

  useEffect(() => {
    if (!finderLive) return;
    const chosen = liveDetectorPictureSize(Platform.OS);
    pictureSizeRef.current = { chosen, available: [chosen] };
    logPictureSizeChoice({ platform: Platform.OS, available: [chosen], chosen });
    setPictureSize(chosen);
  }, [finderLive]);

  useEffect(() => {
    capturingRef.current = false;
  }, [side, reviewUri]);

  useEffect(() => {
    if (!liveCamera) return;
    const fallback = nativeFinderRuntimeFallback(finder.availability);
    if (!fallback.switchToExpoCamera) return;
    setNativeStillFailed(nativeStillFailedState("finder_failed"));
    if (fallback.userMessage) setCaptureError(fallback.userMessage);
  }, [liveCamera, finder.availability]);

  useEffect(() => {
    if (!finderLive || reviewUri) return;
    if (
      shouldAutoCapture({
        enabled: true,
        detection: finder.detection,
        readyToCapture: finder.eligible,
        alreadyCaptured: capturingRef.current,
      })
    ) {
      void capture("auto");
    }
  }, [finderLive, finder.detection, finder.eligible, reviewUri, side]);

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={["#070B18", "#0C101C", "#14101A"]}
        locations={[0, 0.48, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Aurora variant="capture" />
      <View
        style={[
          styles.previewBox,
          { width: preview.width, height: preview.height, top: previewTop },
        ]}
      >
        {liveCamera && finderLive ? (
          <LiveCardDetectorView
            ref={finder.nativeRef}
            enabled
            style={{ width: preview.width, height: preview.height }}
            onObservations={finder.onObservations}
            onLog={(event) => {
              focusLogRef.current = event.nativeEvent;
              logLiveCardDetectorFocus(event.nativeEvent);
            }}
            onError={(event) => {
              logNativeStillFailure(event.nativeEvent?.message ?? "Live card detector onError");
              const fallback = nativeFinderRuntimeFallback("onError");
              setNativeStillFailed(nativeStillFailedState("finder_failed"));
              if (fallback.userMessage) setCaptureError(fallback.userMessage);
            }}
          />
        ) : liveCamera ? (
          <CameraView
            ref={camera}
            style={{ width: preview.width, height: preview.height }}
            facing="back"
            ratio={Platform.OS === "android" ? "4:3" : undefined}
            pictureSize={pictureSize}
            onCameraReady={() => void onCameraReady()}
          />
        ) : null}
        {finderLive ? (
          <CardQuadOverlay
            quad={finder.detection?.corners ?? null}
            width={preview.width}
            height={preview.height}
            stable={Boolean(finder.detection?.stable)}
            holderSuspected={Boolean(finder.detection?.holderSuspected)}
          />
        ) : null}
        <View style={styles.guideLayer} pointerEvents="none">
          <CardFrame width={frameWidth} guides={shot ? "all" : guide}>
            {liveCamera || !frameImage ? null : (
              <View style={styles.cardPad}>
                <Image source={frameImage} style={styles.cardImg} resizeMode="cover" />
              </View>
            )}
          </CardFrame>
        </View>
      </View>

      <View style={[styles.header, { top: topPad + 4 }]}>
        <Glass padded={false} intensity={50} style={styles.headerGlass}>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.hdrBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
          >
            <Icon name="x" size={20} color={color.text} strokeWidth={2.2} />
          </Pressable>
          <View style={styles.steps}>
            <Step n={1} label="Front" active={side === "front"} done={!!frontUri && side === "back"} />
            <View style={styles.stepLine} />
            <Step n={2} label="Back" active={side === "back"} done={!!backUri} />
          </View>
          <View style={styles.hdrBtn} />
        </Glass>
      </View>

      <View style={[styles.previewChip, { top: topPad + 70 }]}>
        <PreviewChip>{PREVIEW_GRADE_LABEL}</PreviewChip>
      </View>

      <View style={[styles.detect, { top: topPad + 108 }]}>
        <View style={[styles.detectInner, captureError ? styles.detectInnerError : null]}>
          <View style={styles.detectDot} />
          <Text
            style={[styles.detectText, captureError ? styles.detectTextError : null]}
            numberOfLines={captureError || finderLive ? 3 : 1}
          >
            {captureError
              ? captureError
              : reviewUri
                ? "Looks square? Confirm or retake."
                : finderLive
                  ? finder.guidance.message
                  : "Card detected · hold steady"}
          </Text>
        </View>
        {!reviewUri && !captureError ? (
          <Text style={styles.surfaceHint}>{SCAN_SURFACE_HINT}</Text>
        ) : null}
      </View>

      <View style={[styles.tipWrap, { bottom: 220 + bottomPad }]}>
        <Glass padded={false} intensity={46} style={styles.tip}>
          <View style={styles.tipIcon}>
            <Icon name="sun" size={18} color={color.violetSoft} strokeWidth={2} />
          </View>
          <Text style={styles.tipText}>
            <Text style={{ fontWeight: "600", color: "#fff" }}>
              {guide === "surface" ? "Kill the glare. " : `${guide[0]!.toUpperCase()}${guide.slice(1)}. `}
            </Text>
            {guide === "surface" ? "Tilt the phone slightly away from overhead lights." : glareTip}
          </Text>
        </Glass>
      </View>

      <View style={[styles.grader, { bottom: 118 + bottomPad }]}>
        <Text style={styles.graderLabel}>Score with</Text>
        <GraderPicker value={grader} onChange={pickGrader} compact />
      </View>

      <View style={[styles.bottom, { paddingBottom: bottomPad + 8 }]}>
        {reviewUri ? (
          <View style={styles.reviewRow}>
            <Button
              label="Retake"
              variant="secondary"
              onPress={() => {
                setCaptureError(null);
                pendingMetaRef.current = null;
                setCap((s) => retakeCapturedPhoto(s));
              }}
            />
            <Button label="Use photo" onPress={confirm} disabled={usePhotoLocked} />
          </View>
        ) : (
          <>
            <Pressable
              onPress={() => void pickFromLibrary()}
              accessibilityRole="button"
              accessibilityLabel={`Upload ${side} from library`}
              style={({ pressed }) => [styles.library, pressed && { opacity: 0.75 }]}
            >
              <View style={styles.libraryIcon}>
                <Icon name="photos" size={22} color="#fff" strokeWidth={2} />
              </View>
              <Text style={styles.libraryLabel} numberOfLines={2}>
                Upload from library
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!permission?.granted && Platform.OS !== "web" && !shot) {
                  void requestPermission();
                  return;
                }
                if (finderLive && !finder.shutterEnabled) return;
                void capture("manual");
              }}
              disabled={finderLive && !finder.shutterEnabled}
              accessibilityRole="button"
              accessibilityLabel={`Capture ${side}`}
              accessibilityState={{ disabled: finderLive && !finder.shutterEnabled }}
              style={({ pressed }) => [
                styles.shutterOuter,
                finderLive && !finder.shutterEnabled && styles.shutterDisabled,
                pressed && finder.shutterEnabled && { transform: [{ scale: 0.96 }] },
              ]}
            >
              <View style={styles.shutterInner} />
            </Pressable>
            <View style={styles.library} />
          </>
        )}
      </View>
    </View>
  );
}

function Step({ n, label, active, done }: { n: number; label: string; active: boolean; done: boolean }) {
  return (
    <View style={[styles.step, (active || done) && styles.stepOn]}>
      <View style={[styles.stepNum, (active || done) && styles.stepNumOn]}>
        <Text style={[styles.stepNumText, (active || done) && styles.stepNumTextOn]}>{n}</Text>
      </View>
      <Text style={[styles.stepLabel, (active || done) && styles.stepLabelOn]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  header: {
    position: "absolute",
    left: 16,
    right: 16,
    height: 52,
    zIndex: 5,
  },
  headerGlass: {
    flex: 1,
    height: 52,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
  },
  hdrBtn: { width: 52, alignItems: "center", justifyContent: "center" },
  steps: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  stepLine: { width: 16, height: 2, backgroundColor: "rgba(255,255,255,0.25)", borderRadius: 2 },
  step: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  stepOn: { backgroundColor: "rgba(61,245,181,0.14)" },
  stepNum: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "#C5CCE6",
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumOn: { backgroundColor: color.mint, borderColor: color.mint },
  stepNumText: { fontSize: 11, fontWeight: "700", color: "#C5CCE6", fontFamily },
  stepNumTextOn: { color: color.mintInk },
  stepLabel: { fontSize: 14, fontWeight: "600", color: "#DDE2F5", fontFamily },
  stepLabelOn: { color: color.mint },
  previewChip: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 4 },
  detect: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 4 },
  detectInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 30,
    maxWidth: "92%",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(3,20,13,0.75)",
    borderWidth: 1,
    borderColor: "rgba(61,245,181,0.45)",
  },
  detectInnerError: {
    borderRadius: 16,
    backgroundColor: "rgba(40,12,16,0.88)",
    borderColor: "rgba(255,107,129,0.5)",
  },
  detectTextError: { color: color.coral, flexShrink: 1 },
  detectDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: color.mint,
  },
  detectText: { color: color.mint, fontSize: 13, fontWeight: "600", fontFamily },
  surfaceHint: {
    marginTop: 8,
    color: color.muted,
    fontSize: 12,
    fontWeight: "600",
    fontFamily,
    textAlign: "center",
    maxWidth: "92%",
  },
  previewBox: {
    position: "absolute",
    left: 0,
    overflow: "hidden",
    backgroundColor: "#000",
    zIndex: 1,
  },
  guideLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  cardPad: { ...StyleSheet.absoluteFill, borderRadius: 12, overflow: "hidden", margin: 6 },
  cardImg: { width: "100%", height: "100%" },
  tipWrap: {
    position: "absolute",
    left: 24,
    right: 24,
  },
  tip: {
    padding: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  tipIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "rgba(143,124,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  tipText: { flex: 1, fontSize: 13.5, lineHeight: 18, color: "#DDE2F5", fontFamily },
  grader: { position: "absolute", left: 24, right: 24, zIndex: 6, gap: 8 },
  graderLabel: {
    fontFamily,
    fontSize: 11,
    letterSpacing: 0.8,
    fontWeight: "600",
    color: color.muted,
    textTransform: "uppercase",
    textAlign: "center",
  },
  bottom: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
  },
  library: {
    width: 88,
    alignItems: "center",
    gap: 6,
  },
  libraryIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  libraryLabel: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 12,
    fontFamily,
  },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: "#3DF5B5",
  },
  shutterDisabled: { opacity: 0.35 },
  reviewRow: { flex: 1, flexDirection: "row", gap: 10, marginHorizontal: 12 },
});
