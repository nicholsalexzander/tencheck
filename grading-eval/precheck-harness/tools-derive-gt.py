#!/usr/bin/env python3
"""Derive ground-truth card quads for the precheck fixtures -> ground-truth.json.

Every row records HOW the quad was derived (`method`) so a reader can tell generator-exact rows from
measured and hand-annotated ones. Coordinates are pixels in the ORIGINAL fixture file, corners ordered
TL, TR, BR, BL. `kind`: card | no-card (no valid card in the frame: any confident outline is wrong) |
ambiguous (excluded from the IoU hard rule, listed in the report).

Run from the harness dir:  python3 tools-derive-gt.py [mustpass-root]   (needs numpy + Pillow)
"""
import csv, json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else "../precheck-mustpass")
MANIFESTS = [ROOT / "manifest.csv", ROOT / "adversarial" / "manifest.csv", ROOT / "adversarial" / "gates" / "manifest.csv"]
CARD_W, CARD_H = 1257, 1760  # physicalCardPng card size (apps/web/src/server/grading/cv/synthetic.ts: frame = card + 2*margin)

def rect(x0, y0, x1, y1): return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]

def bbox_nonbg(path):
    a = np.asarray(Image.open(path).convert("RGB"), dtype=np.int16)
    h, w = a.shape[:2]
    corners = np.concatenate([a[:6, :6].reshape(-1, 3), a[:6, -6:].reshape(-1, 3), a[-6:, :6].reshape(-1, 3), a[-6:, -6:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    m = (np.abs(a - bg).max(axis=2) > 10)
    cols = np.where(m.sum(axis=0) >= 0.03 * h)[0]; rows = np.where(m.sum(axis=1) >= 0.03 * w)[0]
    return rect(int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1), [int(v) for v in bg]

def margin12(w, h, src_wh):
    sw, sh = src_wh; m = round(min(sw, sh) * 0.12)
    assert (w, h) == (sw + 2 * m, sh + 2 * m), (w, h, src_wh)
    return rect(m, m, w - m, h - m)

SRC = {"t206_billy": (588, 1024), "esther_morrison": (978, 1293), "modern_2p5x3p5": (630, 880), "inksparse_back": (630, 880)}
# official_reject_* are card-shaped renders rejected for their CONTENT (screen/grid/print), so their outline target is the card shape.
NO_CARD_PREFIX = ("noncard_", "screen_16x9", "adv_light_", "adv_cream_paper",
                  "adv_16x9_", "gate_rescue_")
AMBIGUOUS = {"official_reject_holder": "card inside a holder; expected holder retake, outline target is undefined",
             "adv_t206_printout_filling_frame": "printout of a card on a sheet; the card-like object is a picture of a card",
             "gate_fills_fitted_over_slack": "off-shape print filling the frame; expected not_card_like, no defined card"}
HAND = {"t206_billy_tight_original": rect(9, 8, 581, 1013)}

out = {}
for mf in MANIFESTS:
    for r in csv.DictReader(open(mf)):
        cid = r["case_id"]; p = mf.parent / r["file"]
        w, h = Image.open(p).size; e = {"frame": [w, h], "file": str(p.relative_to(ROOT))}
        if cid in AMBIGUOUS: e.update(kind="ambiguous", quad=None, method="excluded", source=AMBIGUOUS[cid])
        elif cid.startswith(NO_CARD_PREFIX): e.update(kind="no-card", quad=None, method="manifest", source="manifest expects a not-a-card reject; no card in frame")
        elif cid in HAND: e.update(kind="card", quad=HAND[cid], method="hand", source="hand annotation of the card edge on the Commons original, +-3 px (card has a thin scanner margin)")
        elif cid == "t206_billy_tight_upscale_2315x4032":
            s = 2315 / 588; q = [[round(x * s, 1), round(y * s, 1)] for x, y in HAND["t206_billy_tight_original"]]
            e.update(kind="card", quad=q, method="hand", source="hand annotation of the original scaled by 2315/588 (the fixture is its Lanczos upscale)")
        elif "_12pct" in cid:
            key = next(k for k in SRC if cid.startswith(k)); q = margin12(w, h, SRC[key])
            e.update(kind="card", quad=q, method="generator", source=f"assemble_images.py place_on_bg/place_busy: card {SRC[key]} at margin round(0.12*min(w,h))")
        elif cid.startswith("official_"):
            rot = 2.5 if cid == "official_tilt" else 0; m = (w - CARD_W) // 2
            assert w == CARD_W + 2 * m and h == CARD_H + 2 * m, cid
            if not rot: q = rect(m, m, m + CARD_W, m + CARD_H)
            else:
                cx, cy = w / 2, h / 2; t = math.radians(rot)
                q = [[round(cx + (x - cx) * math.cos(t) - (y - cy) * math.sin(t), 1), round(cy + (x - cx) * math.sin(t) + (y - cy) * math.cos(t), 1)] for x, y in rect(m, m, m + CARD_W, m + CARD_H)]
            e.update(kind="card", quad=q, method="generator", source=f"physicalCardPng: {CARD_W}x{CARD_H} card, margin {m}" + (f", rotated {rot} deg about the frame centre (sign checked against the pixel mask)" if rot else ""))
        elif cid in ("modern_2p5x3p5_tight", "inksparse_back_tight", "sample_card_front", "sample_card_back", "gate_white_border_modern_tight"):
            e.update(kind="card", quad=rect(0, 0, w, h), method="assumption", source="tight fixture: the card fills the frame (generator or product asset cropped to the card edge)")
            # The three listed hard-failure tight rows may be a print-window locator miss; the assumption is unverified.
            if cid in ("modern_2p5x3p5_tight", "sample_card_back", "gate_white_border_modern_tight"):
                e["locator_note"] = "possible print-window locator miss, unverified"
                e["source"] += ". possible print-window locator miss, unverified"
        elif cid == "esther_morrison_tight_back":
            q, bg = bbox_nonbg(p); e.update(kind="card", quad=q, method="measured", source=f"bbox of pixels differing from the scan background {bg} by >10 (+-1 px); tight scan")
        else:
            q, bg = bbox_nonbg(p); e.update(kind="card", quad=q, method="measured", source=f"axis-aligned bbox of pixels differing from the flat background {bg} by >10 (card is upright, +-1 px)")
        out[cid] = e
json.dump({"version": 1, "corner_order": "TL,TR,BR,BL", "coords": "pixels of the original fixture file", "rows": out}, open("ground-truth.json", "w"), indent=1)
from collections import Counter
print(len(out), Counter((v["kind"], v["method"]) for v in out.values()))
