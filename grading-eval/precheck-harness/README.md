# Precheck must-pass harness

Runs the **real TypeScript** precheck (`inspectCardImageSafe` from `card-vision.ts` plus `firstFailingReason` / `cvPrechecks` from `cv-prechecks.ts`) from a read-only repo snapshot on every image in the must-pass manifest. No Gemini, no git writes, no threshold changes.

## Paths

- Harness: `/workspace/tencheck/grading-eval/precheck-harness/`
- Must-pass set: `/workspace/tencheck/grading-eval/precheck-mustpass/`
- Manifest: `/workspace/tencheck/grading-eval/precheck-mustpass/manifest.csv`
- Repo snapshots: `refs/<sha>/` (fetched read-only). `src/prepare-ref.py` copies to `work/<sha>/` and rewrites `@tencheck/shared` imports to a local shim.

## Baseline (current main)

```bash
cd /workspace/tencheck/grading-eval/precheck-harness && npx tsx src/run.ts \
  --ref d8926d820e44d2e80a1f4416233efa6eb43590ce \
  --manifest ../precheck-mustpass/manifest.csv \
  --out ../precheck-mustpass/results/baseline-main-d8926d82
```

## After the Engineer sends fix #2 (PR head SHA)

```bash
# 1. Place the same CV + shared grading files from that SHA under
#    refs/<FULL_SHA>/apps/web/src/server/grading/cv/ and
#    refs/<FULL_SHA>/packages/shared/src/grading/
#    (and copy the verified grade-rules.json if the blob is unchanged).
# 2. Then:

cd /workspace/tencheck/grading-eval/precheck-harness && npx tsx src/run.ts \
  --ref <FULL_SHA> \
  --manifest ../precheck-mustpass/manifest.csv \
  --out ../precheck-mustpass/results/fix2-<SHORT_SHA>
```

## Diff two refs

```bash
cd /workspace/tencheck/grading-eval/precheck-harness && npx tsx src/run.ts \
  --diff d8926d820e44d2e80a1f4416233efa6eb43590ce <FULL_SHA> \
  --manifest ../precheck-mustpass/manifest.csv \
  --out ../precheck-mustpass/results/diff-d8926d82-<SHORT_SHA>
```

`expected` in the manifest is the correct product outcome (must-pass = `pass`, or the reject reason id), not current-main behavior.

## App-encoded column (report-only flips + ground-truth hard rule)

The must-pass gate above feeds each fixture to the precheck as-is. The app never uploads the file as-is:
`apps/mobile/lib/prepare-photo.ts` caps the long edge at 2400 px (never upscales) and **always** re-encodes
as JPEG at quality 0.72 (the capture itself is a 0.85 JPEG). `src/app-encoded.ts` adds two columns per row:

| column | what it feeds the precheck |
| --- | --- |
| `orig` | the fixture file as-is (what `run.ts` does) |
| `app72` | `appEncode()`: EXIF baked in, long edge <= 2400, JPEG q0.72 4:2:0, 1.2 MB oversize ladder |
| `app85_72` | the capture re-encoded at 0.85 first, then `app72` (the real camera path) |

```bash
npm install                      # sharp is a devDependency (native libvips build)
npm test                         # encoder + IoU unit tests (no fixtures needed)
npx tsx src/app-encoded.ts --root <repo root | work/<sha>> --mustpass-root ../precheck-mustpass \
   [--known-failures known-failures.json] [--out out-app-encoded] [--no-phone] \
   [--real-dir <private dir> --real-gt <private json>]
```

* **Flips** (decision, outline source or confident flag differs from `orig`) are printed per encoder with
  totals, and never change the exit code. `run.ts` and the must-pass gate are unchanged.
* **Hard rule** (unchanged, IoU >= 0.97): a confident outline whose IoU against `ground-truth.json` is below 0.97, or any confident outline
  on a frame with no valid card, in any column, is a failure. `known-failures.json` lists the cells that already fail at the pinned
  ref (each row names its failing cells, the IoU of each, and a reason). Those cells are reported as `[known]`. The run still exits 1
  on any new failure AND on any change to a listed cell: a listed cell that now passes (remove the entry), a new cell on a listed
  row, or an IoU that moved by more than `iou_tolerance` (0.01, inclusive). Re-check a previous report with
  `--from-report out/report.json`. Ambiguous ground truth is skipped and listed. Three tight rows
  (`modern_2p5x3p5_tight`, `sample_card_back`, `gate_white_border_modern_tight`) are marked
  `possible print-window locator miss, unverified` in both JSON files because their ground truth assumes the card fills the frame.
* **Ground truth** (`ground-truth.json`, rebuilt by `python3 tools-derive-gt.py <must-pass root>`): every row
  records `method` = generator (exact), measured (flat-background bbox, +-1 px), assumption (tight fixture), or
  hand (annotated). Corners TL,TR,BR,BL in pixels of the original file.
* **Phone-size rows** (`src/gen-phone-fixtures.ts`): six 3024x4032 composites built from the synthetic sources, exact
  ground truth, generated into `images/phone/` (git-ignored); their app encodes are 1800x2400.
* **Private real photos** are never in this repo. `--real-dir/--real-gt` point at a private directory and private
  ground-truth JSON `{file: {frame:[w,h], quad:[[x,y] x4]}}`; the rows are skipped when either is absent. A skip notice
  is printed to the console and to `report.md` (and recorded as `realSkipped` in `report.json`).

* **Determinism** (`src/determinism.ts`, also `npx tsx src/app-encoded.ts --determinism`): in one process, every
  job is inspected in manifest order, then in a seeded shuffle (default seed 20261207), then a repeat pass.
  The same three orders also run as three cold child processes (a fresh process per order), because
  `inspectCache` in `card-vision.ts` (max 32) would otherwise make the in-process shuffle and repeat
  hit the first pass and hide an order-dependent leak. Each job is also inspected standalone in a
  fresh process. A job fails the check if decision, outline source, the confident flag, or the quad
  (IoU between runs below 0.999) differs across those passes. Every differing job is printed with the
  result from each order. **The default is to exit 1 on any difference.** For a report-only CI gate
  (if Chief prefers), pass `--report-only` or set `TENCHECK_DETERMINISM_REPORT_ONLY=1`. This does not
  change the must-pass gate or the 0.97 hard-outline rule. Extra image lists (break, sweep, …) are
  added with `--extra-list name=/path/to.json` (JSON array of `{set,card,enc,path}`). Default columns
  are `orig,app72`. Private real photos follow the same `--real-dir/--real-gt` skip-if-absent rule.

```bash
npx tsx src/determinism.ts --root <repo root | work/<sha>> --mustpass-root ../precheck-mustpass \
   [--out out-determinism] [--seed 20261207] [--columns orig,app72] [--report-only] \
   [--extra-list break=/path/list_break.json --extra-list sweep=/path/list_sweep.json] \
   [--reuse-encoded <dir with app72/*.jpg>] [--real-dir <private dir> --real-gt <private json>]
```

* **Not verified**: iOS ImageIO is not byte-identical to libjpeg; chroma subsampling at 0.72 and the resize filter
  on iOS are assumptions. Treat flips as a sensitivity signal.
