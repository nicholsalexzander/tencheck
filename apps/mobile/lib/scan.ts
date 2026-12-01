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
  requireSampleCard,
  resolveGrader,
  sampleValuesFor,
  uiGrade,
  type FeedbackCategory,
  type GraderId,
  type PlanId,
} from "@tencheck/shared";
import { api, apiBaseUrl, errorMessage, isPreviewMode, toFriendlyError } from "./api";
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
import type { LocalPlan, ScanDraft, ScanPayload, StoredEvent } from "./types";

let draft: ScanDraft | null = null;

export function setScanDraft(next: ScanDraft | null) {
  draft = next;
}

export function getScanDraft(): ScanDraft | null {
  return draft;
}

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

function fromApiJson(json: Record<string, unknown>, preview: boolean, uris?: { front?: string | null; back?: string | null }): ScanPayload {
  const estimate = json.estimate as ScanPayload["estimate"];
  const grader = resolveGrader(json.grader, (json.verdict as ScanPayload["verdict"] | undefined)?.grader);
  const mapped = estimate?.grade_range
    ? mapPredictedRange(estimate.grade_range, grader, estimate.confidence)
    : { low: { label: "—" }, high: { label: "—" } };
  const labels = json.grade_labels as ScanPayload["grade_labels"] | undefined;
  return {
    id: String(json.id),
    created_at: typeof json.created_at === "string" ? json.created_at : new Date().toISOString(),
    preview,
    front_uri: uris?.front ?? null,
    back_uri: uris?.back ?? null,
    grader,
    grade: json.grade as ScanPayload["grade"],
    grade_labels: labels ?? { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: json.limiting_factor as ScanPayload["limiting_factor"],
    photo_quality: (json.photo_quality as string[]) ?? [],
    model_version: String(json.model_version ?? ""),
    cost_usd: Number(json.cost_usd ?? 0),
    estimate,
    card: json.card as ScanPayload["card"],
    verdict: json.verdict as ScanPayload["verdict"],
    share_image_url: String(json.share_image_url ?? ""),
    disclaimer: String(json.disclaimer ?? disclaimerFor(grader)),
    sample_prices_label: String(json.sample_prices_label ?? ""),
    validation: json.validation === "validated" || json.validation === "unvalidated" ? json.validation : undefined,
    official_graded_sample_count:
      typeof json.official_graded_sample_count === "number" ? json.official_graded_sample_count : undefined,
    entitlement: json.entitlement as ScanPayload["entitlement"],
  };
}

async function persistScan(scan: ScanPayload) {
  const scans = await loadScans();
  await saveScans([scan, ...scans.filter((s) => s.id !== scan.id)]);
}

export async function createPreviewScan(input: ScanDraft): Promise<ScanPayload> {
  const entitlement = await entitlementNow();
  const scanId = newId();
  await recordEvent("scan_started", scanId, { card_id: input.cardId, preview: true });
  if (!entitlement.canScan) {
    await recordEvent("paywall_viewed", scanId, { reason: "free_scan_limit", preview: true });
    throw new PaywallNeededError(entitlement);
  }

  const front = await readUriBytes(input.frontUri);
  const back = input.backUri ? await readUriBytes(input.backUri) : null;
  const card = requireSampleCard(input.cardId);
  const grader = resolveGrader(input.grader, await loadDefaultGrader());
  const graded = gradeWithStub({
    front,
    back,
    cardCategory: card.category,
    cardName: `${card.year} ${card.set} ${card.name}`,
    grader,
  });
  const values = sampleValuesFor(card);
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
    front_uri: input.frontUri,
    back_uri: input.backUri,
    grader,
    grade: uiGrade(graded.estimate),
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
  });
  await recordEvent("verdict_shown", scanId, { kind: verdict.kind, preview: true });
  return payload;
}

export async function createRemoteScan(input: ScanDraft): Promise<ScanPayload> {
  const grader = resolveGrader(input.grader, await loadDefaultGrader());
  const start = await api("/api/scans", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "start", cardId: input.cardId, grader }),
  });
  let started: { scan_id?: string } = {};
  try {
    started = (await start.json()) as { scan_id?: string };
  } catch {
    started = {};
  }

  const form = new FormData();
  form.append("cardId", input.cardId);
  form.append("grader", grader);
  if (started.scan_id) form.append("scanId", started.scan_id);
  form.append("front", { uri: input.frontUri, name: "front.jpg", type: "image/jpeg" } as unknown as Blob);
  if (input.backUri) {
    form.append("back", { uri: input.backUri, name: "back.jpg", type: "image/jpeg" } as unknown as Blob);
  }
  const res = await api("/api/scans", { method: "POST", body: form });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = {};
  }
  if (res.status === 402) {
    throw new PaywallNeededError(
      (json.entitlement as ReturnType<typeof computeEntitlement>) ?? (await entitlementNow()),
    );
  }
  if (!res.ok || !json.id) {
    throw toFriendlyError(new Error("scan failed"), res.status);
  }
  const payload = fromApiJson(json, false, { front: input.frontUri, back: input.backUri });
  await persistScan(payload);
  return payload;
}

export async function runScan(input: ScanDraft): Promise<ScanPayload> {
  if (isPreviewMode()) return createPreviewScan(input);
  try {
    return await createRemoteScan(input);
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
    const payload = fromApiJson(json, false, { front: local?.front_uri, back: local?.back_uri });
    await persistScan(payload);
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

export { apiBaseUrl, errorMessage, isPreviewMode };
export type { PlanId, FeedbackCategory, LocalPlan, GraderId };
