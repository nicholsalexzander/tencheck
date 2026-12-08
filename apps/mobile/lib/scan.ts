import {
  APP_VERSION,
  FEEDBACK_CATEGORIES,
  MOCK_PAYMENTS_LABEL,
  PLANS,
  computeEntitlement,
  computeVerdict,
  disclaimerFor,
  gradeWithStub,
  mapPredictedRange,
  photoQualityFlags,
  validationFor,
  getSampleCard,
  gradingCardInput,
  resolveGrader,
  sampleValuesFor,
  scanCardValues,
  uiGrade,
  type FeedbackCategory,
  type GraderId,
  type PlanId,
} from "@tencheck/shared";
import Constants from "expo-constants";
import { SCAN_CLIENT_TIMEOUT_MS, api, apiBaseUrl, errorMessage, errorPresentation, isPreviewMode, toFriendlyError } from "./api";
import { appBuildFromConstants, appMarketingVersionFromConstants } from "./app-version";
import { buildUploadCaptureMeta, serializeCaptureMeta } from "./capture-meta";
import { prepareScanPhotos } from "./prepare-photo";
import { parseScanResponseBody, remoteScanAccepted, remoteScanFailureShape } from "./scan-response";
import { buildScanUploadForm } from "./scan-form";
import { scanUploadParts } from "./scan-photos";
import { readUriBytes } from "./bytes";
import { newId } from "./ids";
import {
  loadEvents,
  loadFeedback,
  loadDefaultGrader,
  loadOrCreateDeviceId,
  loadPlan,
  loadScans,
  saveDefaultGrader,
  saveEvents,
  saveFeedbackAll,
  savePlan,
  saveScans,
} from "./storage";
import { scanPayloadFromApiJson } from "./scan-payload";
import type { LocalPlan, ScanDraft, ScanPayload, StoredEvent } from "./types";

export { scanPayloadFromApiJson } from "./scan-payload";
export { clearScanDraft, getScanDraft, setScanDraft } from "./scan-draft";

export class PaywallNeededError extends Error {
  constructor(public entitlement: ReturnType<typeof computeEntitlement>) {
    super("Free scan limit reached");
    this.name = "PaywallNeededError";
  }
}

async function entitlementNow() {
  const scans = await loadScans();
  const plan = await loadPlan();
  return computeEntitlement({
    completedScanCount: scans.length,
    plan,
  });
}

export async function recordEvent(
  name: StoredEvent["event_name"],
  scanId: string | null,
  props: Record<string, unknown> = {},
) {
  const userId = await loadOrCreateDeviceId();
  const row: StoredEvent = {
    event_name: name,
    user_id: userId,
    scan_id: scanId,
    ts: new Date().toISOString(),
    props,
  };
  const events = await loadEvents();
  events.unshift(row);
  await saveEvents(events);
}

async function persistScan(scan: ScanPayload) {
  const scans = await loadScans();
  await saveScans([scan, ...scans.filter((s) => s.id !== scan.id)]);
}

export async function createPreviewScan(input: ScanDraft): Promise<ScanPayload> {
  const entitlement = await entitlementNow();
  const scanId = newId();
  const grader = resolveGrader(input.grader, await loadDefaultGrader());
  const graderDefaulted = input.grader == null;
  const graderSource = graderDefaulted ? "user_default" : "request";
  await recordEvent("scan_started", scanId, {
    card_id: input.cardId,
    preview: true,
    grader,
    grader_defaulted: graderDefaulted,
    grader_source: graderSource,
  });
  if (!entitlement.canScan) {
    await recordEvent("paywall_viewed", scanId, { reason: "free_scan_limit", preview: true });
    throw new PaywallNeededError(entitlement);
  }

  const front = await readUriBytes(input.frontUri);
  const back = input.backUri ? await readUriBytes(input.backUri) : null;
  const requested = input.cardId ? getSampleCard(input.cardId) : undefined;
  const identity = gradingCardInput(requested);
  const graded = gradeWithStub({
    front,
    back,
    cardCategory: identity.cardCategory,
    cardName: identity.cardName,
    grader,
  });
  const values = requested
    ? sampleValuesFor(requested)
    : scanCardValues({ identification: graded.estimate.card_identification });
  const verdict = computeVerdict({ estimate: graded.estimate, values, grader });
  const mapped = graded.estimate.grade_range
    ? mapPredictedRange(graded.estimate.grade_range, grader, graded.estimate.confidence)
    : { low: { label: "—" }, high: { label: "—" } };
  const validation = validationFor(grader);
  const nextEntitlement = computeEntitlement({
    completedScanCount: (await loadScans()).length + 1,
    plan: await loadPlan(),
  });

  const payload: ScanPayload = {
    id: scanId,
    created_at: new Date().toISOString(),
    preview: true,
    sample_grade: true,
    front_uri: input.frontUri,
    back_uri: input.backUri,
    grader,
    grader_defaulted: graderDefaulted,
    grader_source: graderSource,
    grade: uiGrade(graded.estimate, grader),
    grade_labels: { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: graded.estimate.limiting_attribute,
    photo_quality: photoQualityFlags(graded.estimate),
    model_version: graded.modelVersion,
    cost_usd: graded.costUsd,
    estimate: graded.estimate,
    card: values,
    verdict,
    share_image_url: "",
    disclaimer: disclaimerFor(grader),
    sample_prices_label: values.label,
    validation: validation.validation,
    official_graded_sample_count: validation.officialGradedSampleCount,
    entitlement: nextEntitlement,
  };

  await persistScan(payload);
  await recordEvent("scan_completed", scanId, {
    model_version: graded.modelVersion,
    cost_usd: graded.costUsd,
    grade_low: graded.estimate.grade_range?.low ?? null,
    grade_high: graded.estimate.grade_range?.high ?? null,
    confidence: graded.estimate.confidence ?? null,
    reshoot_required: graded.estimate.reshoot_required,
    preview: true,
    grader,
    grader_defaulted: graderDefaulted,
    grader_source: graderSource,
  });
  await recordEvent("verdict_shown", scanId, {
    kind: verdict.kind,
    preview: true,
    grader,
    grader_defaulted: graderDefaulted,
    grader_source: graderSource,
  });
  return payload;
}

export async function createRemoteScan(
  input: ScanDraft,
  opts?: { signal?: AbortSignal },
): Promise<ScanPayload> {
  const grader = resolveGrader(input.grader, await loadDefaultGrader());
  let prepared: Awaited<ReturnType<typeof prepareScanPhotos>>;
  try {
    prepared = await prepareScanPhotos(input);
  } catch (err) {
    throw toFriendlyError(err, undefined, undefined, undefined, { stage: "prepare" });
  }
  const parts = scanUploadParts(prepared);
  const capture_meta = serializeCaptureMeta(
    buildUploadCaptureMeta({
      front: input.captureMetaFront,
      back: input.captureMetaBack,
      frontPhotoSize: prepared.frontPhotoSize,
      backPhotoSize: prepared.backPhotoSize,
      appVersion: appMarketingVersionFromConstants(Constants),
      appBuild: appBuildFromConstants(Constants),
    }),
  );

  let started: { scan_id?: string } = {};
  try {
    const start = await api("/api/scans", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "start",
        cardId: input.cardId,
        grader,
        ...(prepared.capture_aspect_warning
          ? { capture_aspect_warning: prepared.capture_aspect_warning }
          : {}),
      }),
      signal: opts?.signal,
    });
    started = parseScanResponseBody(await start.text()) as { scan_id?: string };
  } catch (err) {
    throw toFriendlyError(err, undefined, undefined, undefined, { stage: "upload" });
  }

  let res: Response;
  try {
    const form = await buildScanUploadForm({
      cardId: input.cardId,
      grader,
      scanId: started.scan_id,
      parts,
      capture_aspect_warning: prepared.capture_aspect_warning,
      ...(capture_meta ? { capture_meta } : {}),
      // No detector corners / capture hints. capture_meta is numbers/enums
      // for failed-scan logs only; the server still finds edges itself.
    });
    // 115s > 45s Gemini budget (18s + 18s attempts = 36s worst hang) so the
    // client receives grading_busy JSON instead of aborting first.
    res = await api("/api/scans", {
      method: "POST",
      body: form,
      timeoutMs: SCAN_CLIENT_TIMEOUT_MS,
      signal: opts?.signal,
    });
  } catch (err) {
    throw toFriendlyError(err, undefined, undefined, undefined, { stage: "upload" });
  }
  const rawText = await res.text();
  const json = parseScanResponseBody(rawText);
  if (res.status === 402) {
    throw new PaywallNeededError(
      (json.entitlement as ReturnType<typeof computeEntitlement>) ?? (await entitlementNow()),
    );
  }
  if (!remoteScanAccepted(res.status, json)) {
    throw toFriendlyError(new Error("scan failed"), res.status, json, rawText, {
      stage: remoteScanFailureShape(res.status, json, rawText).stage,
    });
  }
  let payload: ScanPayload;
  try {
    payload = scanPayloadFromApiJson(json, false, { front: input.frontUri, back: input.backUri });
  } catch (err) {
    throw toFriendlyError(err, undefined, undefined, undefined, { stage: "parse" });
  }
  try {
    await persistScan(payload);
  } catch {
    /* 200 already succeeded; result screen can refetch by id */
  }
  return payload;
}

export async function runScan(input: ScanDraft, opts?: { signal?: AbortSignal }): Promise<ScanPayload> {
  if (opts?.signal?.aborted) {
    const err = new Error("The operation was aborted.");
    err.name = "AbortError";
    throw toFriendlyError(err);
  }
  if (isPreviewMode()) return createPreviewScan(input);
  try {
    return await createRemoteScan(input, opts);
  } catch (err) {
    if (err instanceof PaywallNeededError) throw err;
    throw toFriendlyError(err);
  }
}

export async function getScan(id: string): Promise<ScanPayload> {
  const local = (await loadScans()).find((s) => s.id === id);
  if (isPreviewMode()) {
    if (!local) throw toFriendlyError(new Error("not found"));
    return local;
  }
  try {
    const res = await api(`/api/scans/${id}`);
    if (!res.ok) {
      if (local) return local;
      throw toFriendlyError(new Error("load failed"), res.status);
    }
    const json = (await res.json()) as Record<string, unknown>;
    let payload: ScanPayload;
    try {
      payload = scanPayloadFromApiJson(json, false, { front: local?.front_uri, back: local?.back_uri });
    } catch (err) {
      if (local) return local;
      throw toFriendlyError(err, undefined, undefined, undefined, { stage: "parse" });
    }
    try {
      await persistScan(payload);
    } catch {
      /* still return the in-memory payload */
    }
    return payload;
  } catch (err) {
    if (local) return local;
    throw toFriendlyError(err);
  }
}

export async function getEntitlement() {
  if (!isPreviewMode()) {
    try {
      const res = await api("/api/me");
      if (res.ok) {
        const json = (await res.json()) as { entitlement: ReturnType<typeof computeEntitlement> };
        return json.entitlement;
      }
    } catch {
      /* fall through to local */
    }
  }
  return entitlementNow();
}

export async function markPaywallViewed() {
  await recordEvent("paywall_viewed", null, { surface: "paywall", preview: isPreviewMode() });
  if (!isPreviewMode()) {
    try {
      await api("/api/me?surface=paywall");
    } catch {
      /* local event already recorded */
    }
  }
}

export async function purchase(plan: "monthly" | "annual") {
  await recordEvent("paywall_viewed", null, { surface: "paywall" });
  if (isPreviewMode()) {
    await savePlan(plan);
    await recordEvent("sandbox_purchase_completed", null, { plan, mock: true, preview: true });
    return {
      receipt: { provider: "mock", plan, mock: true as const, label: MOCK_PAYMENTS_LABEL },
      entitlement: await entitlementNow(),
    };
  }
  const res = await api("/api/purchases", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ plan }),
  });
  const json = (await res.json()) as { error?: string; entitlement?: ReturnType<typeof computeEntitlement> };
  if (!res.ok) throw toFriendlyError(new Error(json.error ?? "purchase"), res.status);
  await savePlan(plan);
  await recordEvent("sandbox_purchase_completed", null, { plan, mock: true });
  return json;
}

export async function submitFeedback(input: {
  message: string;
  category: (typeof FEEDBACK_CATEGORIES)[number] | "";
  scanId: string;
  platform: "ios" | "android" | "web";
}) {
  const row = {
    id: newId("fb"),
    message: input.message,
    category: input.category || null,
    scan_id: input.scanId || null,
    app_version: APP_VERSION,
    platform: input.platform,
    ts: new Date().toISOString(),
  };
  const all = await loadFeedback();
  all.unshift(row);
  await saveFeedbackAll(all);
  await recordEvent("feedback_submitted", input.scanId || null, {
    category: input.category || null,
    app_version: APP_VERSION,
  });

  if (!isPreviewMode()) {
    const res = await api("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        message: input.message,
        category: input.category || null,
        scan_id: input.scanId || null,
        app_version: APP_VERSION,
        platform: input.platform,
      }),
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw toFriendlyError(new Error(json.error ?? "feedback"), res.status);
    }
  }
}

export async function markShared(id: string) {
  await recordEvent("share_card_shared", id, { preview: isPreviewMode() });
  if (!isPreviewMode()) {
    try {
      await api(`/api/scans/${id}/share`, { method: "POST" });
    } catch {
      /* local event already recorded */
    }
  }
}

export async function getDefaultGrader(): Promise<GraderId> {
  if (!isPreviewMode()) {
    try {
      const res = await api("/api/me");
      if (res.ok) {
        const json = (await res.json()) as { default_grader?: string };
        const grader = resolveGrader(json.default_grader, await loadDefaultGrader());
        await saveDefaultGrader(grader);
        return grader;
      }
    } catch {
      /* fall through to local */
    }
  }
  return loadDefaultGrader();
}

export async function setPreferredGrader(grader: GraderId): Promise<GraderId> {
  const next = resolveGrader(grader);
  await saveDefaultGrader(next);
  if (!isPreviewMode()) {
    try {
      await api("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ default_grader: next }),
      });
    } catch {
      /* local preference already saved */
    }
  }
  return next;
}

export { apiBaseUrl, errorMessage, errorPresentation, isPreviewMode };
export type { PlanId, FeedbackCategory, LocalPlan, GraderId };
