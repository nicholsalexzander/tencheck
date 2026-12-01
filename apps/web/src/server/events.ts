import { asc } from "drizzle-orm";
import type {
  AnalyticsEventName,
  SandboxPurchaseCompletedProps,
  ScanCompletedProps,
} from "@tencheck/shared";
import type { AppDb } from "./db";
import { nowIso } from "./ids";
import { events } from "./schema";

export async function recordEvent(
  db: AppDb,
  input: {
    event_name: AnalyticsEventName;
    user_id: string;
    scan_id?: string | null;
    props?: Record<string, unknown>;
    ts?: string;
  },
): Promise<void> {
  await db.insert(events).values({
    eventName: input.event_name,
    userId: input.user_id,
    scanId: input.scan_id ?? null,
    ts: input.ts ?? nowIso(),
    props: JSON.stringify(input.props ?? {}),
  });
}

export async function recordScanCompleted(
  db: AppDb,
  input: {
    user_id: string;
    scan_id: string;
    props: ScanCompletedProps;
  },
): Promise<void> {
  await recordEvent(db, {
    event_name: "scan_completed",
    user_id: input.user_id,
    scan_id: input.scan_id,
    props: input.props,
  });
}

export async function recordSandboxPurchase(
  db: AppDb,
  input: {
    user_id: string;
    scan_id?: string | null;
    props: SandboxPurchaseCompletedProps;
  },
): Promise<void> {
  await recordEvent(db, {
    event_name: "sandbox_purchase_completed",
    user_id: input.user_id,
    scan_id: input.scan_id ?? null,
    props: input.props,
  });
}

export type EventRow = {
  id: number;
  event_name: string;
  user_id: string;
  scan_id: string | null;
  ts: string;
  props: Record<string, unknown>;
};

export async function listEvents(db: AppDb, limit = 100): Promise<EventRow[]> {
  const rows = await db.select().from(events).orderBy(asc(events.id)).limit(limit);
  return rows.map((row) => ({
    id: row.id,
    event_name: row.eventName,
    user_id: row.userId,
    scan_id: row.scanId,
    ts: row.ts,
    props: JSON.parse(row.props) as Record<string, unknown>,
  }));
}
