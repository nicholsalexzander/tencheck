export const FRIENDLY_OFFLINE = "You're offline. Check your connection and try again.";
export const FRIENDLY_TIMEOUT = "That took too long. Try again.";
export const FRIENDLY_NETWORK = "We couldn't reach TenCheck. Try again in a moment.";
export const FRIENDLY_UNAVAILABLE = "The grading service isn't available on this device right now.";
export const FRIENDLY_GENERIC = "Something went wrong. Try again.";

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
  | "bad_request"
  | "unknown";

export type FriendlyErrorShape = {
  code: FriendlyErrorCode;
  message: string;
  retryable: boolean;
};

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

/**
 * Map unknown fetch/runtime failures to a user-facing message.
 * Never returns raw engine text such as "Network request failed".
 */
export function friendlyNetworkError(
  err: unknown,
  opts?: { offline?: boolean; status?: number },
): FriendlyErrorShape {
  if (opts?.offline) {
    return { code: "offline", message: FRIENDLY_OFFLINE, retryable: true };
  }
  const message = rawMessage(err);
  if (looksLikeTimeout(err, message)) {
    return { code: "timeout", message: FRIENDLY_TIMEOUT, retryable: true };
  }
  const status = opts?.status;
  if (status === 401 || status === 403) {
    return { code: "http", message: FRIENDLY_UNAVAILABLE, retryable: true };
  }
  if (typeof status === "number" && status >= 500) {
    return { code: "http", message: FRIENDLY_NETWORK, retryable: true };
  }
  if (looksLikeNetwork(message) || /network|fetch|socket/i.test(message)) {
    return { code: "network", message: FRIENDLY_NETWORK, retryable: true };
  }
  return { code: "unknown", message: FRIENDLY_GENERIC, retryable: true };
}

export function isRawNetworkMessage(text: string): boolean {
  return looksLikeNetwork(text);
}
