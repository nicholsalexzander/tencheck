import { and, count, desc, eq, gte } from "drizzle-orm";
import {
  FEEDBACK_RATE_LIMIT,
  FEEDBACK_RATE_WINDOW_MS,
  feedbackInputSchema,
  type FeedbackInput,
} from "@tencheck/shared";
import type { DbHandles } from "./db";
import { recordEvent } from "./events";
import { newId, nowIso } from "./ids";
import { feedback, users } from "./schema";

export class FeedbackValidationError extends Error {
  readonly status = 400;
  constructor(message: string) {
    super(message);
  }
}

export class FeedbackRateLimitError extends Error {
  readonly status = 429;
  constructor(message = "Too many feedback submissions. Try again later.") {
    super(message);
  }
}

async function getOrCreateUser(handles: DbHandles, deviceId: string) {
  const existing = await handles.db.select().from(users).where(eq(users.deviceId, deviceId)).limit(1);
  if (existing[0]) return existing[0];
  const row = {
    id: newId(),
    deviceId,
    plan: "free",
    planExpiresAt: null as string | null,
    createdAt: nowIso(),
  };
  await handles.db.insert(users).values(row);
  return row;
}

export async function submitFeedback(
  handles: DbHandles,
  deviceId: string,
  raw: unknown,
): Promise<{ id: string }> {
  const parsed = feedbackInputSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new FeedbackValidationError(issue?.message ?? "Invalid feedback");
  }
  const input: FeedbackInput = parsed.data;
  const user = await getOrCreateUser(handles, deviceId);
  const windowStart = new Date(Date.now() - FEEDBACK_RATE_WINDOW_MS).toISOString();
  const [{ n }] = await handles.db
    .select({ n: count() })
    .from(feedback)
    .where(and(eq(feedback.userId, user.id), gte(feedback.createdAt, windowStart)));
  if (Number(n ?? 0) >= FEEDBACK_RATE_LIMIT) {
    throw new FeedbackRateLimitError();
  }

  const id = newId();
  const createdAt = nowIso();
  const category = input.category ?? null;
  const scanId = input.scan_id ?? null;
  await handles.db.insert(feedback).values({
    id,
    userId: user.id,
    scanId,
    category,
    message: input.message,
    appVersion: input.app_version,
    platform: input.platform,
    createdAt,
  });
  await recordEvent(handles.db, {
    event_name: "feedback_submitted",
    user_id: user.id,
    scan_id: scanId,
    props: {
      category,
      platform: input.platform,
      app_version: input.app_version,
      feedback_id: id,
    },
  });
  return { id };
}

export async function listFeedback(handles: DbHandles, limit = 100) {
  const rows = await handles.db.select().from(feedback).orderBy(desc(feedback.createdAt)).limit(limit);
  return rows.map((row) => ({
    id: row.id,
    user_id: row.userId,
    scan_id: row.scanId,
    category: row.category,
    message: row.message,
    app_version: row.appVersion,
    platform: row.platform,
    created_at: row.createdAt,
  }));
}
