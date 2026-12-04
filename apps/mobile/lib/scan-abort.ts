/**
 * In-flight scan abort. The grading screen holds one AbortController, passes
 * its signal into the API client, and ignores any result or error that lands
 * after abort so Back cannot flash a stale grade or timeout card.
 */
export const GRADING_CANCEL_HREF = "/" as const;

export function shouldDropInFlightScan(signal: AbortSignal | null | undefined): boolean {
  return Boolean(signal?.aborted);
}

export function wireParentAbort(controller: AbortController, parent?: AbortSignal | null): () => void {
  if (!parent) return () => {};
  if (parent.aborted) {
    controller.abort();
    return () => {};
  }
  const onAbort = () => controller.abort();
  parent.addEventListener("abort", onAbort, { once: true });
  return () => parent.removeEventListener("abort", onAbort);
}
