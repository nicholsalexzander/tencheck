/** Write official physicalCardPng fixtures from a prepared ref into the must-pass images folder. */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const HARNESS = resolve(HERE, "..");
const REF = process.argv[2] || "d8926d820e44d2e80a1f4416233efa6eb43590ce";
const OUT = resolve(HARNESS, "../precheck-mustpass/images/synthetic");

async function main() {
  const work = join(HARNESS, "work", REF);
  if (!existsSync(work)) {
    execFileSync("python3", [join(HERE, "prepare-ref.py"), REF], { stdio: "inherit" });
  }
  const mod = (await import(
    pathToFileURL(join(work, "apps/web/src/server/grading/cv/synthetic.ts")).href
  )) as {
    physicalCardPng: (opts?: { variant?: string }) => Buffer;
    MUST_NOT_REJECT_VARIANTS: string[];
  };
  mkdirSync(OUT, { recursive: true });
  const variants = [
    ...mod.MUST_NOT_REJECT_VARIANTS,
    "standard",
    "reject_not_card_like",
    "reject_screen",
    "reject_screen_grid",
    "reject_holder",
  ];
  const extras: Record<string, Record<string, unknown>> = {
    borderless_full_art: { left: 0, right: 0, top: 0, bottom: 0 },
  };
  for (const v of variants) {
    const buf = mod.physicalCardPng({ variant: v, ...(extras[v] ?? {}) } as Parameters<typeof mod.physicalCardPng>[0]);
    const dest = join(OUT, `${v}.png`);
    writeFileSync(dest, buf);
    console.log("wrote", dest, buf.length);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
