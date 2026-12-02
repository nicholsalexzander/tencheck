"""SGC steps. Source: live browser capture of gosgc.com/card-grading/scale on 2026-11-28 (../sgc-live/sgc-live-2026-11-28.md).
Re-check on 2026-12-01 via WebFetch returned HTTP 500 (Cloudflare); no scraping attempted."""
import json
from rules_common import *
from rules_psa import psa

CAP = {
    "10PRI": "A \"virtually flawless\" card. 50/50 centering, crisp focus, four sharp corners+, free of stains, no breaks in surface gloss, no print or refractor lines, and no visible wear under magnification.",
    "10GM": "55/45 or better centering, sharp focus, four sharp corners, no visible wear; slight print spot under close scrutiny allowed.",
    9.5: "Appears Gem at first glance, tiny flaw(s).",
}
FACE_NOTE = ("SGC publishes one ratio per grade and does not say front or back. "
             "Alex 2026-12-01 ('All 7 as recommended', relayed via Chief): check both faces. "
             "Back uses the PSA/CGC pattern as a stricter assumption: 75/25 at Gem (front 55) and 90/10 from Mint 9 down.")


def C(r, label):
    back = 75 if r <= 55 else 90
    return cent(r, back, "assumption", SGC, D_SGC, f"{label}: {r}/{100 - r} centering (live capture)", FACE_NOTE)


def sgc():
    psa_steps = {s["grade"]: s for s in psa()["steps"]}

    def proxy(g, kind):
        b = json.loads(json.dumps(psa_steps[g][kind]))
        b.update(prov("assumption", SGC, D_SGC, None,
                      f"PROXY. SGC's lower-grade defect wording was not captured on 2026-11-28 (only centering). TenCheck reuses PSA {g} {kind} limits "
                      f"(from {psa_steps[g][kind]['source_url']}, checked {D1}). Replace once the SGC text is re-read in a browser."))
        b["proxy_of"] = f"psa:{g}:{kind}"
        return b

    def pstep(g, label, c, extra=None):
        return step(g, label, c, proxy(g, "corners"), proxy(g, "edges"), proxy(g, "surface"), extra=extra)

    steps = [
        step(10, "10 PRI (Pristine)",
             cent(50, 50, "assumption", SGC, D_SGC, "50/50 centering",
                  "Face not stated; Pristine applied to BOTH faces (conservative). Confirmed Alex 2026-12-01. Engine adds measurement_tolerance_points."),
             block(L("none"), SGC, D_SGC, "four sharp corners+ ... no visible wear under magnification", "The '+' has no captured footnote."),
             block(L("none"), SGC, D_SGC, "no visible wear under magnification"),
             surf(SGC, D_SGC, "free of stains, no breaks in surface gloss, no print or refractor lines, crisp focus", L("none")),
             quote=CAP["10PRI"], url=SGC, date=D_SGC, extra={"special_label": "pristine_10"}),
        step(10, "10 GM (Gem)", C(55, "10 GM"),
             block(L("none"), SGC, D_SGC, "four sharp corners, no visible wear"),
             block(L("slight", slight=1), SGC, D_SGC, "no visible wear", "'Visible' read as naked-eye; one zoom-only edge flaw tolerated."),
             surf(SGC, D_SGC, "slight print spot under close scrutiny allowed", L("none"), {"print_spot": L("slight", slight=1)}),
             quote=CAP["10GM"], url=SGC, date=D_SGC, extra={"special_label": "gem_mint_10"}),
        step(9.5, "9.5 Mint+", cent(55, 75, "assumption", SGC, D_SGC, None, "No ratio published for 9.5; inherits 10 GM front 55 / back 75 ('appears Gem at first glance')."),
             block(L("slight", slight=2), SGC, D_SGC, CAP[9.5]),
             block(L("slight", slight=2), SGC, D_SGC, CAP[9.5]),
             surf(SGC, D_SGC, "tiny flaw(s)", L("none"),
                  {"print_spot": L("slight", slight=2), "print_line": L("slight", slight=1), "scratch": L("slight", slight=1), "scuff": L("slight", slight=1)},
                  [{"types": ["print_spot", "print_line", "scratch", "scuff"], "min_severity": "slight", "max_items": 2}]),
             quote=CAP[9.5], url=SGC, date=D_SGC),
        pstep(9, "9 Mint", C(60, "9 Mint")),
        pstep(8, "8 NM/MT", C(65, "8 NM/MT")),
        pstep(7, "7 NRMT", C(70, "7 NRMT")),
        pstep(6, "6 EX/NM", C(75, "6 EX/NM")),
        pstep(5, "5 EX", C(80, "5 EX")),
        pstep(4, "4 VG/EX", C(85, "4 VG/EX")),
        pstep(3, "3 VG", C(90, "3 VG")),
        pstep(2, "2 Good", C(90, "2 Good")),
        pstep(1.5, "1.5 Fair", C(90, "1.5 Fair"), extra={"forbidden_corner_types": ["missing_piece"], "forbidden_edge_types": ["tear"]}),
        pstep(1, "1 Poor", cent(None, None, "assumption", SGC, D_SGC, None, "No centering figure captured for Poor 1.")),
    ]
    return {
        "display_name": "SGC",
        "steps": steps,
        "numeric_steps": [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10],
        "half_grades": {
            "mode": "rule", "eligible_base_grades": [2, 3, 4, 5, 6, 7, 8], "no_9_5": False,
            "rule": {"requires_unqualified": True, "centering_margin_points": 5, "max_capping_attributes": 1,
                     "non_capping_attributes_must_pass": "base_grade_plus_1"},
            "published_half_centering_front_max": {"8.5": 65, "7.5": 70},
            **prov("assumption", SGC, D_SGC,
                   "Half grades 1.5-9.5 are listed; 8.5 NM/MT+ 65/35 and 7.5 NM+ 70/30 (same ratios as 8 and 7). SGC 'eliminates tweeners'; descriptions are guidelines.",
                   "SGC publishes no half-point criteria beyond those ratios. TenCheck reuses the PSA-style half rule (assumption). 9.5 is an explicit step; 1.5 Fair is an explicit step."),
        },
        "special_grades": [
            {"grade": 10, "label": "10 PRI", "key": "pristine_10", **prov("published", SGC, D_SGC, CAP["10PRI"])},
            {"grade": 10, "label": "10 GM", "key": "gem_mint_10", **prov("published", SGC, D_SGC, CAP["10GM"])},
        ],
        "gold_label": "Not on the live scale page 2026-11-28; never output 'Gold Label'.",
        "qualifiers": [],
        "ignore_surface_types": [],
        "cut_handling": "SGC scale page (as captured) does not address cut; not graded by the engine.",
        "recheck_2026_12_01": "Alex approved one public-page read. WebFetch -> HTTP 500; curl -> HTTP 403 Cloudflare challenge. 2026-11-28 live capture reused; PSA defect proxy for 9 and below kept. No scraping, no retry loop.",
        "no_grade_flags": prov("assumption", SGC, D_SGC, None, "SGC no-grade codes not captured; suspected alteration => cannot_grade."),
    }
