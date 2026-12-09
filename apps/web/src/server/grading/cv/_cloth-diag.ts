import { cvPrechecks, firstFailingReason } from "@tencheck/shared";
import { lastLocateDrop, locateCard, quadIoU } from "./card-locator";
import { cardOnDarkClothOverTable, type ClothCardKind, type ClothHold } from "./card-locator.test.helpers";
import { inspectCardImage } from "./card-vision";
import { decodeImage } from "./image";
import { physicalCardPng } from "./synthetic";

const reasonOf = (precheck: unknown) => firstFailingReason(precheck, { cv_prechecks: cvPrechecks() });

function dumpInspect(label: string, png: Buffer, face: "front" | "back", gt?: ReturnType<typeof cardOnDarkClothOverTable>["gt"]) {
  const t0 = Date.now();
  const result = inspectCardImage(png, face);
  const ms = Date.now() - t0;
  const cl = result.precheck?.card_like;
  const row = {
    label,
    ms,
    ok: result.ok,
    confident: cl?.outline_confident ?? false,
    sleeve: cl?.sleeve_band ?? false,
    source: result.ok ? result.quad.source : "n/a",
    reason: reasonOf(result.precheck),
    holder: result.precheck?.holder_plastic,
    iou: result.ok && gt ? +quadIoU(result.quad.points, gt).toFixed(3) : null,
  };
  console.log(JSON.stringify(row));
}

const FRONT = { face: "front" as const, heightFrac: 0.81, leftFrac: 0.095, topFrac: 0.0585 };
const KINDS: ClothCardKind[] = ["light_border", "dark_border", "pokemon_back"];
const HOLDS: ClothHold[] = [
  "bare",
  "toploader_1.03",
  "toploader_1.06",
  "toploader_1.12",
  "sleeve",
  "print_window",
  "print_4x6",
];

{
  const spec = { ...FRONT, face: "front" as const };
  const { png, gt } = cardOnDarkClothOverTable(spec);
  const work = decodeImage(png);
  const located = locateCard(work, undefined, { maxAspectPct: 4, cleanCorners: true });
  console.log("FRONT locate", lastLocateDrop.step, located ? +quadIoU(located.quad, gt).toFixed(3) : null);
  dumpInspect("FRONT inspect", png, "front", gt);
}
{
  const spec = { face: "back" as const, heightFrac: 0.78, leftFrac: 0.08, topFrac: 0.107 };
  const { png, gt } = cardOnDarkClothOverTable(spec);
  const work = decodeImage(png);
  const located = locateCard(work, undefined, { maxAspectPct: 4, cleanCorners: true });
  console.log("BACK locate", lastLocateDrop.step, located ? +quadIoU(located.quad, gt).toFixed(3) : null);
  dumpInspect("BACK inspect", png, "back", gt);
}

dumpInspect("reject_holder", physicalCardPng({ variant: "reject_holder" }), "front");

for (const kind of KINDS) {
  for (const hold of HOLDS) {
    const { png, gt } = cardOnDarkClothOverTable({ ...FRONT, kind, hold });
    const face = kind === "pokemon_back" ? "back" : "front";
    dumpInspect(`${kind} ${hold}`, png, face, gt);
  }
}
