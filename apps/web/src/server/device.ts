export function deviceIdFrom(request: Request): string {
  const header = request.headers.get("x-device-id")?.trim();
  if (header) return header;
  const url = new URL(request.url);
  const query = url.searchParams.get("device_id")?.trim();
  if (query) return query;
  return "anonymous-web";
}
