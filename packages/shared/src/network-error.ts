export const FRIENDLY_OFFLINE = "You're offline. Check your connection and try again.";
export const FRIENDLY_TIMEOUT = "That took too long. Try again.";
export const FRIENDLY_NETWORK = "We couldn't reach TenCheck. Try again in a moment.";
export const FRIENDLY_UNAVAILABLE = "The grading service isn't available on this device right now.";
export const FRIENDLY_GENERIC = "Something went wrong. Try again.";

export type ScanStage = "prepare" | "upload" | "parse" | "grade";

const RAW_NETWORK_SNIPPETS = [
  "network request failed",
  "failed to fetch",
  "load failed",
  "networkerror",
  "network error",
  "the internet connection appears to be offline",
  "could not connect to the server",
  "econnrefused",
  "enotfound",
  "econnreset",
  "etimedout",
  "fetch failed",
];

export type FriendlyErrorCode =
  | "offline"
  | "timeout"
  | "network"
  | "http"
  | "payload_too_large"
  | "grading_busy"
  | "not_a_card"
  | "retake"
  | "unavailable"
  | "grading_unavailable"
  | "bad_request"
  | "prepare_failed"
  | "not_found"
  | "internal_error"
  | "unparseable"
  | "upload_failed"
  | "unknown";

export type FriendlyErrorShape = {
  code: FriendlyErrorCode;
  message: string;
  retryable: boolean;
  debug: string;
  stage?: ScanStage;
};

const SANITIZE_MAX = 72;

export function sanitizeThrownError(err: unknown): string {
  const name = err instanceof Error && err.name ? err.name : "Error";
  const raw = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  let msg = raw
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, "[uri]")
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (msg.length > SANITIZE_MAX) msg = `${msg.slice(0, SANITIZE_MAX - 1)}…`;
  if (!msg) return name;
  return `${name}: ${msg}`;
}

export function scanDebugLine(input: {
  stage?: ScanStage;
  status?: number;
  code?: string;
  noResponse?: "network" | "timeout";
  thrown?: unknown;
}): string {
  const stage = input.stage ?? (input.status != null ? "upload" : "grade");
  const code = input.code ?? "unknown";
  let base: string;
  if (input.noResponse && input.status == null) base = `${stage} · ${input.noResponse}`;
  else if (typeof input.status === "number") base = `${stage} · HTTP ${input.status} · ${code}`;
  else base = `${stage} · ${code}`;
  if (
    input.thrown != null &&
    (code === "unknown" || code === "prepare_failed" || code === "upload_failed")
  ) {
    const extra = sanitizeThrownError(input.thrown);
    if (extra) return `${base} · ${extra}`;
  }
  return base;
}

function rawMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "";
}

function looksLikeNetwork(message: string): boolean {
  const lower = message.toLowerCase();
  return RAW_NETWORK_SNIPPETS.some((snippet) => lower.includes(snippet));
}

function looksLikeTimeout(err: unknown, message: string): boolean {
  const lower = message.toLowerCase();
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  if (err instanceof Error && err.name === "AbortError") return true;
  return lower.includes("timeout") || lower.includes("timed out") || lower.includes("aborted");
}

function withDebug(
  shape: Omit<FriendlyErrorShape, "debug" | "stage">,
  opts?: { offline?: boolean; status?: number; stage?: ScanStage; thrown?: unknown },
): FriendlyErrorShape {
  const stage = opts?.stage ?? (opts?.status != null ? "upload" : "grade");
  const noResponse =
    opts?.status != null
      ? undefined
      : shape.code === "timeout"
        ? "timeout"
        : shape.code === "network" || shape.code === "offline"
          ? "network"
          : undefined;
  return {
    ...shape,
    stage,
    debug: scanDebugLine({
      stage,
      status: opts?.status,
      code: shape.code,
      noResponse,
      thrown: shape.code === "unknown" ? (opts?.thrown ?? undefined) : undefined,
    }),
  };
}

/**
 * Map unknown fetch/runtime failures to a user-facing message.
 * Never returns raw engine text such as "Network request failed".
 */
export function friendlyNetworkError(
  err: unknown,
  opts?: { offline?: boolean; status?: number; stage?: ScanStage },
): FriendlyErrorShape {
  if (opts?.offline) {
    return withDebug({ code: "offline", message: FRIENDLY_OFFLINE, retryable: true }, { ...opts, thrown: err });
  }
  const message = rawMessage(err);
  if (looksLikeTimeout(err, message)) {
    return withDebug({ code: "timeout", message: FRIENDLY_TIMEOUT, retryable: true }, { ...opts, thrown: err });
  }
  const status = opts?.status;
  if (status === 401 || status === 403) {
    return withDebug({ code: "http", message: FRIENDLY_UNAVAILABLE, retryable: true }, { ...opts, thrown: err });
  }
  if (typeof status === "number" && status >= 500) {
    return withDebug({ code: "http", message: FRIENDLY_NETWORK, retryable: true }, { ...opts, thrown: err });
  }
  if (looksLikeNetwork(message) || /network|fetch|socket/i.test(message)) {
    return withDebug({ code: "network", message: FRIENDLY_NETWORK, retryable: true }, { ...opts, thrown: err });
  }
  return withDebug({ code: "unknown", message: FRIENDLY_GENERIC, retryable: true }, { ...opts, thrown: err });
}

export function isRawNetworkMessage(text: string): boolean {
  return looksLikeNetwork(text);
}
