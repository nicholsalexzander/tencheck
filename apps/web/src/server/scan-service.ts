import fs from "node:fs/promises";
import path from "node:path";
import { and, count, desc, eq } from "drizzle-orm";
import {
  DISCLAIMER,
  INVALID_GRADER_MESSAGE,
  MOCK_PAYMENTS_LABEL,
  PLANS,
  companyPredictionsFor,
  displayValuesFor,
  gradingModelLabel,
  isSampleGrade,
  computeEntitlement,
  computeVerdict,
  disclaimerFor,
  mapPredictedRange,
  photoQualityFlags,
  validationFor,
  getSampleCard,
  gradingCardInput,
  hasSamplePrices,
  identifiedSampleCard,
  applyMissingScanGrader,
  parseScanRequestGrader,
  tryParseGraderId,
  graderRulesLabel,
  DEFAULT_GRADER,
  sampleValuesFor,
  scanCardValues,
  shippingFor,
  uiGrade,
  type UiGrade,
  isAnalyticsEventName,
  type AnalyticsEventName,
  type GradeEstimate,
  type GraderId,
  type GraderSource,
  type PlanId as EntitlementPlan,
  type VerdictMath,
} from "@tencheck/shared";
import type { DbHandles } from "./db";
import { lookupReplicatedScan, replicateScan } from "./scan-store";
import { recordEvent, recordSandboxPurchase, recordScanCompleted } from "./events";
import { getGradingProvider, type GradingProvider } from "./grading/index";
import { newId, nowIso } from "./ids";
import { recordScanId, recordScanTimings } from "./scan-request-log";
import { getPaymentsProvider, type PlanId } from "./payments/index";
import { receipts, scans, users } from "./schema";
import { renderShareCardPng } from "./share-card";

export class PaywallError extends Error {
  readonly code = "paywall" as const;
  constructor(public entitlement: ReturnType<typeof computeEntitlement>) {
    super("Free scan limit reached");
  }
}

export class NotFoundError extends Error {
  constructor(message = "Not found") {
    super(message);
  }
}

export class InvalidGraderError extends Error {
  readonly code = "bad_request" as const;
  constructor(message = INVALID_GRADER_MESSAGE) {
    super(message);
    this.name = "InvalidGraderError";
  }
}

export type ScanGraderInput = {
  grader?: string | null;
  graderKeyPresent?: boolean;
  appVersion?: string | null;
};

export type ResolvedScanGrader = {
  grader: GraderId;
  defaulted: boolean;
  source: GraderSource;
};

/**
 * Validate `grader` before any user/entitlement work.
 *
 * Missing key (or null): apply the user's saved default, else PSA.
 * Empty string: missing only when `x-app-version` is a numeric TestFlight
 * build ≤ 12; new clients get 400 and do not consume a free scan.
 */
function parseRequestedGrader(input: ScanGraderInput): Extract<
  ReturnType<typeof parseScanRequestGrader>,
  { ok: true }
> {
  const parsed = parseScanRequestGrader(input.grader, {
    appVersion: input.appVersion,
    keyPresent: input.graderKeyPresent ?? input.grader !== undefined,
  });
  if (!parsed.ok) throw new InvalidGraderError();
  return parsed;
}

function resolveScanGrader(
  parsed: ReturnType<typeof parseRequestedGrader>,
  user: { defaultGrader: string; defaultGraderSet?: boolean | null },
): ResolvedScanGrader {
  if (parsed.status === "present") {
    return { grader: parsed.grader, defaulted: false, source: "request" };
  }
  return applyMissingScanGrader(user.defaultGrader, Boolean(user.defaultGraderSet));
}

function graderEventProps(resolved: ResolvedScanGrader) {
  return {
    grader: resolved.grader,
    grader_defaulted: resolved.defaulted,
    grader_source: resolved.source,
  };
}

export type ScanResult = {
  id: string;
  user_id: string;
  created_at: string;
  grader: GraderId;
  grader_defaulted: boolean;
  grader_source: GraderSource;
  grader_label: string;
  card: ReturnType<typeof sampleValuesFor>;
  estimate: GradeEstimate;
  grade: UiGrade;
  grade_labels: { low: string; high: string };
  limiting_factor: GradeEstimate["limiting_attribute"];
  photo_quality: ReturnType<typeof photoQualityFlags>;
  model_version: string;
  cost_usd: number;
  verdict: VerdictMath;
  share_image_url: string;
  disclaimer: string;
  sample_prices_label: string;
  validation: "validated" | "unvalidated";
  official_graded_sample_count: number;
  entitlement: ReturnType<typeof computeEntitlement>;
  company_predictions?: GradeEstimate["company_predictions"];
  sample_grade: boolean;
  /** Gemini model id from model_version. Omitted/null when Gemini was not called. */
  grading_model?: string | null;
  /** True when the grade came from GEMINI_FALLBACK_MODEL, not the primary. */
  graded_by_backup?: boolean;
};

async function getOrCreateUser(handles: DbHandles, deviceId: string) {
  const existing = await handles.db.select().from(users).where(eq(users.deviceId, deviceId)).limit(1);
  if (existing[0]) return existing[0];
  const row = {
    id: newId(),
    deviceId,
    plan: "free",
    planExpiresAt: null as string | null,
    defaultGrader: "PSA",
    defaultGraderSet: false,
    createdAt: nowIso(),
  };
  await handles.db.insert(users).values(row);
  return row;
}

async function entitlementFor(handles: DbHandles, userId: string, plan: string, planExpiresAt: string | null) {
  const [{ n }] = await handles.db
    .select({ n: count() })
    .from(scans)
    .where(eq(scans.userId, userId));
  return computeEntitlement({
    completedScanCount: Number(n ?? 0),
    plan: (plan as EntitlementPlan) || "free",
    planExpiresAt,
  });
}

function graderFromStoredRow(
  row: typeof scans.$inferSelect,
  verdict: VerdictMath,
): ResolvedScanGrader {
  const stored = tryParseGraderId(row.grader);
  const source = (row.graderSource as GraderSource | null) ?? undefined;
  if (stored) {
    const defaulted = Boolean(row.graderDefaulted);
    return {
      grader: stored,
      defaulted,
      source: source ?? (defaulted ? "legacy_default_psa" : "request"),
    };
  }
  const fromVerdict = tryParseGraderId(verdict.grader);
  if (fromVerdict) {
    return { grader: fromVerdict, defaulted: true, source: source ?? "user_default" };
  }
  return { grader: DEFAULT_GRADER, defaulted: true, source: "legacy_default_psa" };
}

function toResult(
  row: typeof scans.$inferSelect,
  entitlement: ReturnType<typeof computeEntitlement>,
): ScanResult {
  const estimate = JSON.parse(row.estimateJson) as GradeEstimate;
  const verdict = JSON.parse(row.verdictJson) as VerdictMath;
  const card = scanCardValues({ cardId: row.cardId, identification: estimate.card_identification });
  const resolved = graderFromStoredRow(row, verdict);
  const grader = resolved.grader;
  const mapped = estimate.grade_range
    ? mapPredictedRange(estimate.grade_range, grader, estimate.confidence)
    : { low: { label: "—" }, high: { label: "—" } };
  const validation = validationFor(grader);
  const modelLabel = gradingModelLabel(row.modelVersion);
  const company_predictions = companyPredictionsFor(estimate.company_predictions, grader);
  return {
    id: row.id,
    user_id: row.userId,
    created_at: row.createdAt,
    grader,
    grader_defaulted: resolved.defaulted,
    grader_source: resolved.source,
    grader_label: graderRulesLabel(grader, resolved.defaulted),
    card,
    estimate: { ...estimate, company_predictions },
    grade: uiGrade(estimate, grader),
    grade_labels: verdict.gradeLabels ?? { low: mapped.low.label, high: mapped.high.label },
    limiting_factor: estimate.limiting_attribute,
    photo_quality: photoQualityFlags(estimate),
    model_version: row.modelVersion,
    cost_usd: row.costUsd,
    verdict,
    share_image_url: `/api/share/${row.id}/image`,
    disclaimer: disclaimerFor(grader),
    sample_prices_label: card.label,
    validation: validation.validation,
    official_graded_sample_count: validation.officialGradedSampleCount,
    entitlement,
    company_predictions,
    sample_grade: isSampleGrade({ modelVersion: row.modelVersion }),
    grading_model: modelLabel.modelId,
    graded_by_backup: modelLabel.backup,
  };
}

export async function startScanJob(
  handles: DbHandles,
  input: { deviceId: string; cardId?: string } & ScanGraderInput,
): Promise<{
  scan_id: string;
  user_id: string;
  grader: GraderId;
  grader_defaulted: boolean;
  grader_source: GraderSource;
  entitlement: ReturnType<typeof computeEntitlement>;
}> {
  const parsed = parseRequestedGrader(input);
  const user = await getOrCreateUser(handles, input.deviceId);
  const resolved = resolveScanGrader(parsed, user);
  const entitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  const scanId = newId();
  recordScanId(scanId);
  await recordEvent(handles.db, {
    event_name: "scan_started",
    user_id: user.id,
    scan_id: scanId,
    props: { card_id: input.cardId ?? null, ...graderEventProps(resolved) },
  });
  return {
    scan_id: scanId,
    user_id: user.id,
    grader: resolved.grader,
    grader_defaulted: resolved.defaulted,
    grader_source: resolved.source,
    entitlement,
  };
}

export async function setDefaultGrader(
  handles: DbHandles,
  deviceId: string,
  grader: GraderId,
): Promise<GraderId> {
  const user = await getOrCreateUser(handles, deviceId);
  await handles.db
    .update(users)
    .set({ defaultGrader: grader, defaultGraderSet: true })
    .where(eq(users.id, user.id));
  return grader;
}

export async function createScan(
  handles: DbHandles,
  input: {
    deviceId: string;
    cardId?: string;
    front: Buffer;
    back: Buffer | null;
    scanId?: string;
  } & ScanGraderInput,
  provider: GradingProvider = getGradingProvider(),
): Promise<ScanResult> {
  const parsed = parseRequestedGrader(input);
  const user = await getOrCreateUser(handles, input.deviceId);
  const scanGrader = resolveScanGrader(parsed, user);
  const grader = scanGrader.grader;
  const entitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  if (!entitlement.canScan) {
    recordScanId(input.scanId);
    await recordEvent(handles.db, {
      event_name: "paywall_viewed",
      user_id: user.id,
      scan_id: input.scanId ?? null,
      props: { reason: "free_scan_limit" },
    });
    throw new PaywallError(entitlement);
  }

  const requested = input.cardId ? getSampleCard(input.cardId) : undefined;
  const scanId = input.scanId ?? newId();
  recordScanId(scanId);
  const identity = gradingCardInput(requested);
  const graded = await provider.grade({
    front: input.front,
    back: input.back,
    cardCategory: identity.cardCategory,
    cardName: identity.cardName,
    grader,
  });
  const sampleGrade = isSampleGrade({
    sampleGrade: graded.sampleGrade,
    modelVersion: graded.modelVersion,
  });
  const resolved =
    identifiedSampleCard({
      cardId: requested?.id,
      identification: graded.estimate.card_identification,
    }) ?? requested;
  const values = resolved ? sampleValuesFor(resolved) : scanCardValues({});
  const shipping = shippingFor(grader);
  const shippingUsd = Number(process.env.SHIPPING_ESTIMATE_USD ?? shipping.estimateUsd);
  const verdict = computeVerdict({
    estimate: graded.estimate,
    values,
    grader,
    shipping: {
      estimateUsd: Number.isFinite(shippingUsd) ? shippingUsd : shipping.estimateUsd,
      label: shipping.label,
      verified: shipping.verified,
      sourceUrl: shipping.sourceUrl,
    },
  });

  if (!input.scanId) {
    await recordEvent(handles.db, {
      event_name: "scan_started",
      user_id: user.id,
      scan_id: scanId,
      props: { card_id: resolved?.id ?? null, ...graderEventProps(scanGrader) },
    });
  }

  const persistStarted = Date.now();
  const frontPath = path.join(handles.uploadDir, `${scanId}-front.bin`);
  await fs.writeFile(frontPath, input.front);
  let backPath: string | null = null;
  if (input.back) {
    backPath = path.join(handles.uploadDir, `${scanId}-back.bin`);
    await fs.writeFile(backPath, input.back);
  }

  const sharePath = path.join(handles.uploadDir, `${scanId}-share.png`);
  const priced = hasSamplePrices(values.cardId);
  const display = displayValuesFor(values, grader);
  const png = await renderShareCardPng({
    cardName: values.cardName,
    setLine: priced ? `${values.year} · ${values.set}` : "",
    grader,
    graderDefaulted: scanGrader.defaulted,
    grade: uiGrade(graded.estimate, grader),
    values: {
      raw: display.raw,
      grade9: display.nine,
      grade10: display.ten,
      nineLabel: display.nineLabel,
      tenLabel: display.tenLabel,
    },
    verdict,
    sampleGrade,
    modelVersion: graded.modelVersion,
  });
  await fs.writeFile(sharePath, png);

  const createdAt = nowIso();
  const scanRow = {
    id: scanId,
    userId: user.id,
    cardId: resolved?.id ?? "",
    grader,
    graderDefaulted: scanGrader.defaulted,
    graderSource: scanGrader.source,
    frontPath,
    backPath,
    estimateJson: JSON.stringify(graded.estimate),
    modelVersion: graded.modelVersion,
    costUsd: graded.costUsd,
    verdictJson: JSON.stringify(verdict),
    sharePath,
    createdAt,
  };
  await handles.db.insert(scans).values(scanRow);
  await replicateScan(handles.scanStore, { deviceId: input.deviceId, scan: scanRow });

  await recordScanCompleted(handles.db, {
    user_id: user.id,
    scan_id: scanId,
    props: {
      model_version: graded.modelVersion,
      cost_usd: graded.costUsd,
      grade_low: graded.estimate.grade_range?.low ?? null,
      grade_high: graded.estimate.grade_range?.high ?? null,
      confidence: graded.estimate.confidence ?? null,
      reshoot_required: graded.estimate.reshoot_required,
      ...graderEventProps(scanGrader),
      prompt_tokens: graded.promptTokens,
      completion_tokens: graded.completionTokens,
    },
  });
  await recordEvent(handles.db, {
    event_name: "verdict_shown",
    user_id: user.id,
    scan_id: scanId,
    props: { kind: verdict.kind, ...graderEventProps(scanGrader) },
  });
  await recordEvent(handles.db, {
    event_name: "share_card_created",
    user_id: user.id,
    scan_id: scanId,
    props: {},
  });

  const nextEntitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  recordScanTimings({ persist: Date.now() - persistStarted });
  return toResult(scanRow, nextEntitlement);
}

export async function getScan(handles: DbHandles, id: string, deviceId: string): Promise<ScanResult> {
  const user = await getOrCreateUser(handles, deviceId);
  const rows = await handles.db
    .select()
    .from(scans)
    .where(and(eq(scans.id, id), eq(scans.userId, user.id)))
    .limit(1);
  let row = rows[0];
  if (!row) {
    const replica = await lookupReplicatedScan(handles.scanStore, id);
    if (replica?.deviceId === deviceId) row = replica.scan;
  }
  if (!row) throw new NotFoundError("Scan not found");
  const entitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  return toResult(row, entitlement);
}

export async function getSharePng(handles: DbHandles, id: string): Promise<Buffer> {
  const rows = await handles.db.select().from(scans).where(eq(scans.id, id)).limit(1);
  const row = rows[0];
  if (!row?.sharePath) throw new NotFoundError("Share card not found");
  return fs.readFile(row.sharePath);
}

export async function markShared(handles: DbHandles, id: string, deviceId: string): Promise<void> {
  const result = await getScan(handles, id, deviceId);
  await recordEvent(handles.db, {
    event_name: "share_card_shared",
    user_id: result.user_id,
    scan_id: result.id,
    props: {},
  });
}

export async function getMe(
  handles: DbHandles,
  deviceId: string,
  opts?: { surface?: string | null },
) {
  const user = await getOrCreateUser(handles, deviceId);
  if (opts?.surface === "paywall") {
    await recordEvent(handles.db, {
      event_name: "paywall_viewed",
      user_id: user.id,
      scan_id: null,
      props: { surface: "paywall" },
    });
  }
  const entitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  const payments = getPaymentsProvider();
  return {
    user_id: user.id,
    device_id: deviceId,
    default_grader: tryParseGraderId(user.defaultGrader) ?? DEFAULT_GRADER,
    entitlement,
    payments: {
      provider: payments.id,
      label: payments.label,
      mock: payments.id === "mock",
      plans: PLANS,
    },
    disclaimer: DISCLAIMER,
  };
}

export async function purchasePlan(
  handles: DbHandles,
  input: { deviceId: string; plan: PlanId; scanId?: string | null },
) {
  const user = await getOrCreateUser(handles, input.deviceId);
  await recordEvent(handles.db, {
    event_name: "paywall_viewed",
    user_id: user.id,
    scan_id: input.scanId ?? null,
    props: { surface: "paywall" },
  });
  const provider = getPaymentsProvider();
  const receipt = await provider.purchase({ userId: user.id, plan: input.plan });
  const expires = new Date();
  if (input.plan === "annual") expires.setFullYear(expires.getFullYear() + 1);
  else expires.setMonth(expires.getMonth() + 1);

  await handles.db.insert(receipts).values({
    id: newId(),
    userId: user.id,
    provider: receipt.provider,
    plan: receipt.plan,
    mock: receipt.mock,
    amountCents: receipt.amountCents,
    rawJson: JSON.stringify(receipt.raw),
    createdAt: nowIso(),
  });
  await handles.db
    .update(users)
    .set({ plan: input.plan, planExpiresAt: expires.toISOString() })
    .where(eq(users.id, user.id));

  await recordSandboxPurchase(handles.db, {
    user_id: user.id,
    scan_id: input.scanId ?? null,
    props: { plan: input.plan, mock: true },
  });

  const fresh = await handles.db.select().from(users).where(eq(users.id, user.id)).limit(1);
  const entitlement = await entitlementFor(
    handles,
    user.id,
    fresh[0]?.plan ?? input.plan,
    fresh[0]?.planExpiresAt ?? expires.toISOString(),
  );
  return {
    receipt: {
      provider: receipt.provider,
      plan: receipt.plan,
      mock: true as const,
      amount_cents: receipt.amountCents,
      label: provider.id === "mock" ? MOCK_PAYMENTS_LABEL : provider.label,
    },
    entitlement,
  };
}

export async function listRecentScans(handles: DbHandles, deviceId: string, limit = 10) {
  const user = await getOrCreateUser(handles, deviceId);
  const rows = await handles.db
    .select()
    .from(scans)
    .where(eq(scans.userId, user.id))
    .orderBy(desc(scans.createdAt))
    .limit(limit);
  const entitlement = await entitlementFor(handles, user.id, user.plan, user.planExpiresAt);
  return rows.map((row) => toResult(row, entitlement));
}

export function isAnalyticsName(name: string): name is AnalyticsEventName {
  return isAnalyticsEventName(name);
}
