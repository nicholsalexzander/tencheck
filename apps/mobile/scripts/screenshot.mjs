#!/usr/bin/env node
/**
 * Render Nightvault screens at iPhone 15 (393×852) via Expo web + Playwright.
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.SCREENSHOT_DIR || path.resolve(ROOT, "../../docs/screens-v3");
const PORT = Number(process.env.SHOT_PORT || 19006);
const BASE = `http://127.0.0.1:${PORT}`;

const SHOTS = [
  { name: "01-home.png", path: "/?shot=1" },
  { name: "02-capture.png", path: "/scan?shot=1" },
  { name: "03-result-psa.png", path: "/result/demo-psa?shot=1" },
  { name: "04-result-cgc.png", path: "/result/demo-cgc?shot=1" },
  { name: "05-result-sgc.png", path: "/result/demo-sgc?shot=1" },
  { name: "06-compare.png", path: "/compare/demo?shot=1" },
  { name: "07-settings-grader.png", path: "/settings?shot=1" },
  { name: "08-vault-list.png", path: "/vault?shot=1" },
  { name: "09-vault-detail.png", path: "/vault/demo-ember?shot=1" },
  { name: "10-vault-history.png", path: "/vault?shot=1&focus=history" },
  { name: "11-paywall.png", path: "/paywall?shot=1" },
];

function startExpo() {
  const child = spawn("npx", ["expo", "start", "--web", "--port", String(PORT)], {
    cwd: ROOT,
    env: {
      ...process.env,
      CI: "1",
      EXPO_NO_TELEMETRY: "1",
      EXPO_PUBLIC_SHOT: "1",
      BROWSER: "none",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.stdout.write(d));
  child.stderr.on("data", (d) => process.stderr.write(d));
  return child;
}

async function waitForServer(url, timeoutMs = 180_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Expo web did not start at ${url}`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const expo = startExpo();
  const chromePath = process.env.CHROME_PATH || "/usr/local/bin/google-chrome";
  try {
    await waitForServer(BASE);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const browser = await chromium.launch({
      executablePath: chromePath,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
    });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      colorScheme: "dark",
    });
    const page = await context.newPage();
    for (const shot of SHOTS) {
      const url = `${BASE}${shot.path}`;
      console.log("screenshot", url);
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90_000 });
      await page.waitForFunction(
        () => {
          const t = document.body?.innerText || "";
          return t.length > 40;
        },
        { timeout: 90_000 },
      );
      await page.waitForTimeout(900);
      await page.screenshot({
        path: path.join(OUT, shot.name),
        type: "png",
      });
    }
    await Promise.race([browser.close(), new Promise((resolve) => setTimeout(resolve, 3000))]);
  } finally {
    try {
      expo.kill("SIGTERM");
    } catch {
      /* already exited */
    }
    setTimeout(() => {
      try {
        expo.kill("SIGKILL");
      } catch {
        /* already exited */
      }
      process.exit(0);
    }, 400);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
