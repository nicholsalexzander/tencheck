import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { deviceIdFrom } from "@/server/device";
import {
  FeedbackRateLimitError,
  FeedbackValidationError,
  listFeedback,
  submitFeedback,
} from "@/server/feedback";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50)));
  const rows = await listFeedback(getDb(), limit);
  return NextResponse.json({ table: "feedback", feedback: rows });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = await submitFeedback(getDb(), deviceIdFrom(request), body);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof FeedbackValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof FeedbackRateLimitError) {
      return NextResponse.json({ error: err.message }, { status: 429 });
    }
    const message = err instanceof Error ? err.message : "Feedback failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
