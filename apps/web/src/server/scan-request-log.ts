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
}): string {
  return JSON.stringify({
    event: "scans",
    request_id: input.requestId,
    status: input.status,
    duration_ms: input.durationMs,
    app_version: input.appVersion,
  });
}

export function logScanRequest(request: Request, status: number, startedAt: number): void {
  console.info(
    scanRequestLogLine({
      requestId: requestIdFrom(request),
      status,
      durationMs: Date.now() - startedAt,
      appVersion: appVersionFrom(request),
    }),
  );
}
