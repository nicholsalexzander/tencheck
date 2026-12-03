import { AsyncLocalStorage } from "node:async_hooks";

export const GEMINI_LOG_MESSAGE_MAX = 120;

export type GeminiScanLog = {
  gemini_status?: number;
  gemini_error?: string | null;
  gemini_message?: string | null;
};

type ScanLogStore = { gemini?: GeminiScanLog };

const scanLogAls = new AsyncLocalStorage<ScanLogStore>();

export function withScanLogContext<T>(fn: () => T): T {
  return scanLogAls.run({}, fn);
}

/**
 * Strip API keys and URL query strings (including `?key=`) before any Gemini
 * error text is copied onto the scans log line. Never pass images or the prompt
 * into this helper.
 */
export function sanitizeGeminiLogText(raw: string, max = GEMINI_LOG_MESSAGE_MAX): string {
  let msg = raw
    .replace(/https?:\/\/[^\s"'\\]+/gi, (url) => url.replace(/\?[\s\S]*$/, ""))
    .replace(/[?&](?:key|api[_-]?key)=[^&\s"'\\]+/gi, "")
    .replace(/\b(?:x-goog-api-key|api[_-]?key)\s*[:=]\s*\S+/gi, "[redacted]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (msg.length > max) msg = `${msg.slice(0, max - 1)}…`;
  return msg;
}

export function recordGeminiScanLog(info: {
  status?: number;
  error?: string | null;
  message?: string | null;
}): void {
  const store = scanLogAls.getStore();
  if (!store) return;
  const next: GeminiScanLog = {};
  if (info.status != null) next.gemini_status = info.status;
  if (info.error) next.gemini_error = info.error;
  if (info.message) next.gemini_message = info.message;
  store.gemini = next;
}

export function geminiScanLogFromStore(): GeminiScanLog | undefined {
  return scanLogAls.getStore()?.gemini;
}

export function requestIdFrom(request: Request): string {
  return request.headers.get("x-vercel-id")?.trim() || request.headers.get("x-request-id")?.trim() || "local";
}

export function appVersionFrom(request: Request): string | null {
  const value = request.headers.get("x-app-version")?.trim();
  return value || null;
}

export function scanRequestLogLine(input: {
  requestId: string;
  status: number;
  durationMs: number;
  appVersion: string | null;
  geminiStatus?: number;
  geminiError?: string | null;
  geminiMessage?: string | null;
}): string {
  const payload: Record<string, unknown> = {
    event: "scans",
    request_id: input.requestId,
    status: input.status,
    duration_ms: input.durationMs,
    app_version: input.appVersion,
  };
  if (input.geminiStatus != null) payload.gemini_status = input.geminiStatus;
  if (input.geminiError) payload.gemini_error = input.geminiError;
  if (input.geminiMessage) payload.gemini_message = input.geminiMessage;
  return JSON.stringify(payload);
}

export function logScanRequest(request: Request, status: number, startedAt: number): void {
  const gemini = geminiScanLogFromStore();
  console.info(
    scanRequestLogLine({
      requestId: requestIdFrom(request),
      status,
      durationMs: Date.now() - startedAt,
      appVersion: appVersionFrom(request),
      geminiStatus: gemini?.gemini_status,
      geminiError: gemini?.gemini_error,
      geminiMessage: gemini?.gemini_message,
    }),
  );
}
