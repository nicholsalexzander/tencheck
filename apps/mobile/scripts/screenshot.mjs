#!/usr/bin/env node
/**
 * Render each mobile screen at iPhone 15 Pro (393×852 @3x) via Expo web + Playwright.
 */
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.SCREENSHOT_DIR || "/opt/cursor/artifacts/screens";
const PORT = Number(process.env.SHOT_PORT || 19006);
const BASE = `http://127.0.0.1:${PORT}`;

const ALL_SHOTS = [
  { name: "01-onboarding.png", path: "/onboarding?shot=1" },
  { name: "02-home.png", path: "/?shot=1" },
  { name: "03-capture.png", path: "/scan?shot=1" },
  { name: "04-grading.png", path: "/grading?shot=1" },
  { name: "05-result.png", path: "/result/demo?shot=1" },
  { name: "06-paywall.png", path: "/paywall?shot=1" },
  { name: "07-settings.png", path: "/settings?shot=1" },
];

const V2B_SHOTS = [
  { name: "02-home-v2b.png", path: "/?shot=1" },
  { name: "03-capture-v2b.png", path: "/scan?shot=1" },
  { name: "05-result-v2b.png", path: "/result/demo?shot=1" },
];

const SHOTS = process.env.SHOT_SET === "v2b" ? V2B_SHOTS : ALL_SHOTS;

function startExpo() {
  const child = spawn(
    "npx",
    ["expo", "start", "--web", "--port", String(PORT)],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        CI: "1",
        EXPO_NO_TELEMETRY: "1",
        EXPO_PUBLIC_SHOT: "1",
        BROWSER: "none",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  child.stdout.on("data", (d) => process.stdout.write(d));
  child.stderr.on("data", (d) => process.stderr.write(d));
  return child;
}

async function waitForServer(url, timeoutMs = 120_000) {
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
    const browser = await chromium.launch({
      executablePath: chromePath,
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
    });
    const context = await browser.newContext({
      viewport: { width: 393, height: 852 },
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
        { timeout: 60_000 },
      );
      await page.waitForTimeout(700);
      await page.screenshot({
        path: path.join(OUT, shot.name),
        type: "png",
      });
    }
    await Promise.race([
      browser.close(),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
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
