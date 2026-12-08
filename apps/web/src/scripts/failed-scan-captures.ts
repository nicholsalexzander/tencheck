/**
 * List or download private failed-scan captures.
 *
 * Usage:
 *   pnpm --filter @tencheck/web failed-scan-captures list
 *   pnpm --filter @tencheck/web failed-scan-captures get <scanId> --out /tmp/captures
 *
 * Auth (one of):
 *   --api https://host  + FAILED_SCAN_CAPTURE_TOKEN   (admin HTTP, never public)
 *   BLOB_READ_WRITE_TOKEN                             (direct private Blob SDK)
 *
 * Writes files only to --out (required for get). Never writes into the repo.
 */
import fs from "node:fs/promises";
import path from "node:path";
import {
  getFailedScanCapture,
  listFailedScanCaptures,
  purgeAllFailedScanCaptures,
  setFailedScanCaptureTestHooks,
} from "../server/failed-scan-capture";
import { createPrivateBlobFailedScanStore, loadPrivateBlobSdk } from "../server/failed-scan-store";

const args = process.argv.slice(2);
const command = args[0] ?? "list";
const apiIdx = args.indexOf("--api");
const apiBase = apiIdx >= 0 ? args[apiIdx + 1] : undefined;
const outIdx = args.indexOf("--out");
const outDir = outIdx >= 0 ? args[outIdx + 1] : undefined;
const scanId = command === "get" || command === "purge" ? args[1] : undefined;

function adminToken(): string {
  const token = process.env.FAILED_SCAN_CAPTURE_TOKEN?.trim();
  if (!token) {
    throw new Error("FAILED_SCAN_CAPTURE_TOKEN is required for --api");
  }
  return token;
}

async function viaApi(pathname: string): Promise<Response> {
  if (!apiBase) throw new Error("missing --api");
  const url = new URL(pathname, apiBase.endsWith("/") ? apiBase : `${apiBase}/`);
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${adminToken()}`,
      Accept: "application/json, application/octet-stream",
    },
    cache: "no-store",
  });
  return res;
}

async function useDirectStore(): Promise<void> {
  if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    throw new Error("Set BLOB_READ_WRITE_TOKEN or pass --api with FAILED_SCAN_CAPTURE_TOKEN");
  }
  const store = createPrivateBlobFailedScanStore(await loadPrivateBlobSdk());
  setFailedScanCaptureTestHooks({ store });
}

async function main(): Promise<void> {
  if (command === "purge-all") {
    if (apiBase) throw new Error("purge-all is local/direct Blob only (no HTTP purge route)");
    await useDirectStore();
    const result = await purgeAllFailedScanCaptures();
    console.log(JSON.stringify({ deleted: result.deleted.length, scan_ids: result.deleted }));
    return;
  }

  if (command === "list") {
    if (apiBase) {
      const res = await viaApi("/api/admin/failed-scan-captures");
      const text = await res.text();
      if (!res.ok) throw new Error(`${res.status} ${text}`);
      console.log(text);
      return;
    }
    await useDirectStore();
    const captures = await listFailedScanCaptures();
    console.log(JSON.stringify({ captures }, null, 2));
    return;
  }

  if (command === "get") {
    if (!scanId) throw new Error("get requires a scan id");
    if (!outDir) throw new Error("get requires --out <dir> (outside the repo)");
    await fs.mkdir(outDir, { recursive: true });
    if (apiBase) {
      const metaRes = await viaApi(`/api/admin/failed-scan-captures/${encodeURIComponent(scanId)}`);
      const metaText = await metaRes.text();
      if (!metaRes.ok) throw new Error(`${metaRes.status} ${metaText}`);
      const metaPath = path.join(outDir, `${scanId}.json`);
      await fs.writeFile(metaPath, metaText);
      for (const file of ["front", "back"] as const) {
        const fileRes = await viaApi(
          `/api/admin/failed-scan-captures/${encodeURIComponent(scanId)}?file=${file}`,
        );
        if (fileRes.status === 404) continue;
        if (!fileRes.ok) throw new Error(`${fileRes.status} ${await fileRes.text()}`);
        const buf = Buffer.from(await fileRes.arrayBuffer());
        await fs.writeFile(path.join(outDir, `${scanId}-${file}`), buf);
      }
      console.log(JSON.stringify({ wrote: outDir, scan_id: scanId }));
      return;
    }
    await useDirectStore();
    const record = await getFailedScanCapture(scanId);
    if (!record) throw new Error("not found");
    const { front_bytes, back_bytes, ...meta } = record;
    await fs.writeFile(path.join(outDir, `${scanId}.json`), JSON.stringify(meta, null, 2));
    await fs.writeFile(path.join(outDir, `${scanId}-front`), front_bytes);
    if (back_bytes) await fs.writeFile(path.join(outDir, `${scanId}-back`), back_bytes);
    console.log(JSON.stringify({ wrote: outDir, scan_id: scanId }));
    return;
  }

  throw new Error(`unknown command ${command} (list | get <id> --out DIR | purge-all)`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
