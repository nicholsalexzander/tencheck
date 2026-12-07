"""Findings schema, retake rules and algorithm description (all TenCheck design assumptions)."""
from rules_common import SEV, D1, TENCHECK, prov

DIAMOND = ["none", "very_slight", "slight", "moderate", "extremely_noticeable", "near_miscut", "miscut"]

FINDINGS = {
    "is_trading_card": {
        "type": "{value: bool, confidence: 0-1}",
        "required": True,
        "definition": (
            "A loose trading card (sports, non-sports, or TCG) photographed as itself, not in a holder. "
            "Set value to false when the photo is: a screen or screenshot (a photo of a phone, monitor, or TV); "
            "a printout or proxy; any other rectangle that is not a card; or a card inside a sleeve, toploader, or slab. "
            "This finding reports what is in the photo. The vision model must never assign a grade or score."
        ),
    },
    "severity_scale": {
        "order": SEV,
        "definitions": {
            "none": "Nothing visible in the zoomed evidence crop.",
            "slight": "Visible only in the zoomed crop / under magnification; invisible at arm's length ('slightest', 'under magnification', 'close scrutiny').",
            "minor": "Small but visible to the naked eye on a close look ('touch of wear', 'fuzzy', 'slight fraying', 'light scratch').",
            "moderate": "Clearly visible at normal viewing ('dinged', 'very minor rounding', 'chipping', 'noticeable').",
            "heavy": "Obvious and widespread ('rounded', 'heavy', 'heavier staining').",
            "severe": "Extreme or destructive ('extreme rounding', edge-to-edge crease, missing stock).",
        },
        **prov("assumption", TENCHECK, D1, None, "TenCheck vocabulary the vision model reports; tune when labeled slabs exist."),
    },
    "centering": {
        "fields": ["front_lr", "front_tb", "back_lr", "back_tb"],
        "value": "number 50-100: larger-border share in percent (60 means 60/40)",
        "face_value": "max(lr, tb) per face (PSA: 'the percent of difference at the most off-center part of the card')",
        "per_axis": {"confidence": "0-1 border/frame detection confidence", "uncertainty_points": "number >= 0 (+/- measurement error)"},
        "producer": "opencv only; the language model never measures centering",
        "design_borderless": {"type": "bool", "confidence": "0-1",
                              "rule": "If value is true and confidence >= 0.90, centering is not_measurable: no retake for null axes / low centering confidence / high uncertainty; centering is excluded from the attribute cap (it does not pass or fail any step, and measured ratios are ignored so a filled 50/50 cannot inflate the grade); half-points that need a centering margin are blocked; the result note is 'centering not measurable'; confidence gets the assumption x0.90. If value is true but confidence < 0.90, retake (centering_confidence) — the skip is not certain. Alex 2026-12-01, all 7 as recommended."},
        "not_measurable": "Output note when design_borderless is accepted. It is not a finding the model invents a ratio for.",
    },
    "corners": {
        "count": 4, "positions": ["top_left", "top_right", "bottom_left", "bottom_right"],
        "item": {"position": "enum", "severity": "severity_scale", "type": "enum", "confidence": "0-1", "evidence_crop": "uri", "face_worst": "front|back"},
        "types": ["none", "whitening", "fraying", "fuzzy", "ding", "rounding", "bend", "missing_piece"],
        "note": "One item per corner = worst of front and back.",
    },
    "edges": {
        "count": 4, "positions": ["top", "bottom", "left", "right"],
        "item": {"position": "enum", "severity": "severity_scale", "type": "enum", "confidence": "0-1", "evidence_crop": "uri", "face_worst": "front|back"},
        "types": ["none", "whitening", "roughness", "chipping", "notching", "ding", "tear"],
    },
    "surface": {
        "item": {"type": "enum", "face": "front|back", "severity": "severity_scale", "count": "int >= 1", "confidence": "0-1", "evidence_crop": "uri"},
        "types": ["print_spot", "print_line", "scratch", "scuff", "gloss_loss", "stain", "wax_stain", "crease", "dent", "writing",
                  "focus_registration", "border_discoloration", "pitting", "missing_surface", "surface_break", "staple_hole", "tear", "warping"],
        "crease_severity": {"minor": "light crease", "moderate": "moderate crease", "heavy": "heavy crease, not edge to edge",
                            "severe": "edge-to-edge crease (if it breaks the surface ALSO report surface_break)"},
        "scan_confidence": "surface_scan_confidence (0-1) per face is REQUIRED; an empty list means 'looked and saw nothing'.",
    },
    "cut": {"diamond_cut": DIAMOND, "confidence": "0-1"},
    "flags": {"alteration_suspected": "{value: bool, confidence: 0-1} (trim, recolor, restoration, cleaning, pressed crease)",
              "holder_present": "bool", "multiple_cards_or_slab": "bool", "card_category": "sports|non_sports|tcg"},
    "photo_quality": {"per_image": ["face", "card_long_side_px", "native_px_per_mm", "blur_laplacian_var", "corner_blur_laplacian_var_min",
                                    "glare_fraction", "glare_in_corner_or_border", "quad_detected", "quad_fit_residual_px",
                                    "max_corner_angle_dev_deg", "rectified_aspect_error_pct", "frame_margin_pct", "occlusion"]},
    "precheck": {
        "path": "findings.precheck",
        "producer": "opencv / card-vision only; the language model never fills this block",
        "required_for_grade": True,
        "missing_behavior": "fail_closed",
        "note": "See the top-level cv_prechecks section for measurements, thresholds, and must_not_reject.",
    },
}

_NOT_A_CARD_USER_MESSAGE = (
    "This doesn't look like a loose trading card. "
    "Please photograph one real card, out of any sleeve, toploader or slab, "
    "and not a screen or a printout."
)

_R = [
    ("not_a_card",
     "is_trading_card is missing, value is false, or confidence is below 0.80. "
     "Boundary is inclusive: value true and confidence >= 0.80 is required to grade. "
     "Applies to every grader (PSA, SGC, CGC), before any grading, photo-quality, borderless, or centering check.",
     0.80,
     "TenCheck will not score a photo that is not a confirmed loose trading card "
     "(a screen or screenshot, a printout or proxy, any other rectangle that is not a card, "
     "or a card inside a sleeve, toploader, or slab)."),
    ("missing_face", "front or back image missing", None, "Back centering and reverse stains are graded by all three companies."),
    ("holder", "flags.holder_present == true", True, "Sleeve/toploader hides edge wear and adds false scratches."),
    ("multi", "flags.multiple_cards_or_slab == true", True, "One raw card per photo; slabs are out of domain."),
    ("resolution", "round(card_long_side_px) < threshold (rounded half up to whole pixels; sub-pixel measurement noise)", 1200, "About 13.5 px/mm on an 88.9 mm card (was 1600 / 18 px/mm). Lowered so a card filling about half the frame still passes; the app now uploads 2400 px and the server measures the card from the full upload. Below this corner fraying is not reliably resolvable (rubric v0 section 6)."),
    ("native_density", "native_px_per_mm < threshold in any corner/edge crop (no upscaling)", 13.49, "Zoomed crops must be native pixels (was 18). 1200 px / 88.9 mm = 13.498 px/mm, so the floor is 13.49: 13.5 would reject a card of exactly 1200 px that passes resolution."),
    ("blur_global", "blur_laplacian_var < threshold (gray, rectified card resized to 1600 px long side)", 100, "Common OpenCV sharpness cutoff; tune on labeled photos."),
    ("blur_corner", "corner_blur_laplacian_var_min < threshold", 60, "Every corner crop must be sharp."),
    ("glare_global", "glare_fraction > threshold (pixels with HSV V>=250 and S<=25 inside the card quad)", 0.01, "Glare hides scratches and print lines."),
    ("glare_critical", "glare_in_corner_or_border == true", True, "Glare on a corner or the border band makes corners or centering unmeasurable."),
    ("quad", "quad_detected == false OR quad_fit_residual_px > threshold", 2.0, "Card outline must be found to rectify and measure."),
    ("skew", "max_corner_angle_dev_deg > threshold (before rectification)", 8.0, "Strong keystone biases centering even after homography."),
    ("aspect", "rectified_aspect_error_pct > threshold vs 63.5x88.9 mm", 1.5, "Bad rectification means bad centering."),
    ("framing", "frame_margin_pct < threshold on any side", 2.0, "Edge chipping needs background visible around the card."),
    ("occlusion", "occlusion == true", True, "Fingers or objects over the card."),
    ("centering_confidence", "any centering axis confidence < threshold", 0.80, "Inner frame not reliably found."),
    ("centering_uncertainty", "any centering axis uncertainty_points > threshold", 1.5, "Published lines are 5 points apart; more than 1.5 points of error makes the cap unreliable."),
    ("finding_confidence", "any corner/edge/surface/cut/alteration finding confidence < threshold, or any surface_scan_confidence < threshold", 0.80,
     "Engineer placeholder 0.80 CONFIRMED as the hard floor. Findings 0.80-0.89 are accepted but widen the range one severity each way."),
    ("missing_finding", "fewer than 4 corners or 4 edges, any centering axis null (unless design_borderless is true at confidence >= 0.90), surface_scan_confidence missing, or flags.alteration_suspected missing; for a grader whose steps limit diamond cut (CGC and SGC), cut missing", None, "Never fill a gap with a guess. Borderless/full-art cards with a confirmed design_borderless flag skip the centering-axis requirement instead of retaking."),
    ("range_too_wide", "for the chosen grader, high - low > threshold", 1.0, "If uncertainty still spans more than one whole grade, ask for a better photo instead of reporting a guess."),
]
# Plain-language retake copy for every retake rule (2026-12-06, PR #27 round 3). The user never sees
# a raw rule id. When several reasons fire, the app shows the message of the reason that comes first in
# _MESSAGE_PRIORITY (most actionable first: wrong object/holder, size, occlusion, framing, outline, angle,
# glare, blur, then the model-side checks). Copy is TenCheck product copy (assumption).
_TOO_SMALL = ("The card is too small in the photo. Move closer so the card fills most of the frame, "
              "with a little space around all four edges.")
_GLARE = "There's a reflection on the card. Tilt it or move away from the light and retake."
_PHOTO_USER_MESSAGES = {
    "missing_face": "We need photos of both the front and the back. Add the missing side and try again.",
    "holder": "Please take the card out of any sleeve, toploader or slab and photograph the card itself.",
    "multi": "Please photograph one card at a time, out of any slab.",
    "resolution": _TOO_SMALL,
    "native_density": _TOO_SMALL,
    "blur_global": "The photo is blurry. Hold the phone steady, tap the card to focus, and retake.",
    "blur_corner": "A corner of the card is blurry. Hold the phone flat above the card, tap to focus, and retake.",
    "glare_global": _GLARE,
    "glare_critical": _GLARE,
    "quad": "We couldn't find all four edges of the card. Lay it flat on a plain surface that contrasts "
            "with its border, with a little space around all four edges.",
    "skew": "The card is at an angle in the photo. Hold the phone directly above the card and retake.",
    "aspect": ("This card size isn't supported yet. TenCheck grades standard 2.5 x 3.5 inch cards. If this "
               "is a standard card, lay it flat, hold the phone directly above it, and retake."),
    "framing": "Part of the card's edge is at the edge of the photo. Leave a little space around all four edges.",
    "occlusion": "Something is covering part of the card. Move fingers and objects off the card and retake.",
    "centering_confidence": ("We couldn't measure the card's borders for centering. Lay it flat on a plain "
                             "background, hold the phone directly above it, and retake."),
    "centering_uncertainty": ("We couldn't measure the card's borders precisely enough for centering. Hold the "
                              "phone directly above the card in even light and retake."),
    "finding_confidence": ("We couldn't see the corners, edges and surface clearly enough. Retake in even "
                           "light with the card filling most of the frame."),
    "missing_finding": ("We couldn't check every corner and edge. Retake with the whole card in the frame, "
                        "in even light."),
    "range_too_wide": ("We couldn't narrow the grade down enough from this photo. Retake in even light with "
                       "the card filling most of the frame."),
}
# Most actionable first. not_a_card and the CV pre-checks are always shown first (engine returns them alone).
# resolution / native_density rank ahead of occlusion so a too-small photo is not described as covered.
_MESSAGE_PRIORITY = [
    "not_a_card", "missing_face", "holder", "multi", "resolution", "native_density", "occlusion", "framing",
    "quad", "aspect", "skew", "glare_critical", "glare_global", "blur_global", "blur_corner",
    "centering_confidence", "centering_uncertainty", "finding_confidence", "missing_finding",
    "range_too_wide", "model_output_invalid",
]
# Copy for reasons that are not retake_rules, and the fallback for any unknown reason.
RETAKE_COPY = {
    "priority": _MESSAGE_PRIORITY,
    "extra_user_messages": {
        "model_output_invalid": "Something went wrong while reading this photo. Please try again.",
        "holder_sleeve": "Remove the card from its holder or sleeve and retake.",
    },
    "fallback_user_message": "We couldn't grade this photo. Retake it on a plain background in even light.",
    "status": "assumption",
    "interpretation": True,
    "source_url": None,
    "checked_date": "2026-12-07",
    "notes": "TenCheck product copy and display order. resolution/native_density rank ahead of occlusion. No rule id is ever shown to the user.",
}

# Glare-peak opening (PR #27 round 4). ON by default: enabled per Alex 2026-12-06.
GLARE_OPENING = {
    "enabled": True,
    "radius_mm": 1.5,
    "applies_to": ["glare_global", "glare_critical"],
    "definition": (
        "Before glare_fraction and glare_in_corner_or_border are measured, the clipped-pixel mask "
        "(HSV V>=250 and S<=25 on the rectified card) is opened with a disk of radius_mm (exact "
        "Euclidean distance; radius in px = radius_mm * long side px / 88.9). A clipped pixel counts "
        "as glare only if it is part of a solid bright patch about 2 * radius_mm = 3 mm across."
    ),
    "derivation": (
        "Engineer/Grading Lead choice, not fitted: a 1.5 mm radius keeps a solid bright patch 3 mm or "
        "more across and drops anything narrower (scattered specks, thin printed white strokes, holo "
        "sparkle). Unit tests on an 18 px/mm card: an 8 mm hot spot on the border still fires, a 2 mm "
        "one does not, a 20 mm central reflection stays above the 1% glare_global share. Effect on the "
        "6 real photos at 1600/2400 (PR #27 round 3): glare_critical on 12 of 12 runs without the "
        "opening, 0 of 12 with it."
    ),
    "status": "assumption",
    "interpretation": True,
    "source_url": "tencheck:design-assumption",
    "checked_date": "2026-12-06",
    "notes": (
        "enabled per Alex 2026-12-06. TenCheck Engineer / Grading Lead assumption, not calibrated on "
        "labeled slabs. Known gap: a soft, low-contrast sheen (Growlithe real photo, top edge) has few "
        "fully clipped pixels and no longer fires; see CALIBRATION-TODO.md. Testing override: env "
        "TENCHECK_GLARE_OPENING_MM (a positive mm value, or 0/off to use the old every-pixel rule). "
        "Python reference: rules_engine.py takes glare_fraction and glare_in_corner_or_border as "
        "measured inputs and has no glare measurement of its own, so there is nothing to port; the "
        "opening lives only in card-vision.ts (documented gap)."
    ),
}

# Sleeve-band rule (PR #27 round 5). ON by default: enabled per Alex 2026-12-06.
SLEEVE_BAND = {
    "enabled": True,
    "applies_to": ["precheck_sleeve_band"],
    "definition": (
        "After an outline is trusted, look for a clean card-shaped quad (aspect error <= 1.0%, edges "
        "along >= 95% of every side, corners that stop) inside it at scale_min..scale_max (linear). "
        "Split the ring between the two quads into four side bands (each trimmed 20% of the ring "
        "width at both edges). On Rec.601 luma, per side: uniform_fraction = share of band pixels "
        "within tone_tolerance of that side's median. The rule fires when every side has "
        "uniform_fraction >= uniform_fraction_min, the four side medians agree within "
        "side_spread_max, and their mean is >= luma_min. A hit makes the outline non-confident and "
        "the photo retakes as precheck_sleeve_band with the card_like.sleeve_user_message."
    ),
    "threshold": {
        "scale_min": 1.02,
        "scale_max": 1.16,
        "uniform_fraction_min": 0.75,
        "tone_tolerance": 12,
        "side_spread_max": 5,
        "luma_min": 200,
        "band_trim": 0.2,
    },
    "derivation": (
        "Measured on the 118-image list after the inside-crop candidate search (same crop as "
        "holdsCardInside; round7/sb_off.json vs sb_on.json, 2026-12-07). The shipped rule flags 6 of "
        "9 sweep sleeves that were confident with the flag off (sample 1.06/1.09, crisp "
        "1.06/1.09/1.12/1.15) and both break-set sleeves that were confident (sample and crisp 1.06). "
        "It misses all 3 remaining 1.03x sleeves (sample and crisp IoU 0.946, modern IoU 0.957; the "
        "band is too thin). 1.06x toploaders can still be trusted (crisp IoU 0.954, sample IoU 0.967). "
        "Trusted-wrong sleeves on the sweep (confident, IoU < 0.97) drop from 6 to 3, all 1.03x, IoU "
        "0.946-0.957. It also flags 10 of 36 plain synthetic cards with a flat white border (GL dark: "
        "white_ctrl x4, 50_50, 58_42; GL ratio white 1.08-1.16 x4): their border measures like the "
        "sleeve band (luma 238 vs 228). Not tuned on real sleeved phone photos; a real 1958 Topps Jim "
        "Brown white-border scan is flagged. The earlier '12 of 12 opaque sleeves at 1.06-1.15x' "
        "figure used extra inner candidates in an offline probe, not the shipped search."
    ),
    "status": "assumption",
    "interpretation": True,
    "source_url": "tencheck:design-assumption",
    "checked_date": "2026-12-07",
    "notes": (
        "enabled per Alex 2026-12-06. TenCheck Engineer / Grading Lead assumption. Thresholds stay "
        "assumptions until there are real sleeved phone photos. Known costs (see CALIBRATION-TODO.md): "
        "it flags 10 of 36 GL ratio/dark plain synthetic cards with a flat white border; it misses "
        "1.03x sleeves and can still trust 1.06x toploaders (IoU 0.946-0.967); the false-flag rate on "
        "real white borders is unknown (it flags the 1958 Topps Jim Brown scan); and vs main, a "
        "mis-seated card in a sleeve can get a wrong centering subgrade if the sleeve outline is "
        "trusted. Zero new retakes on the 6 real photos at 1600/2400, the 4 E2 fixtures and the "
        "strict-harness rows that pass today (hard condition). Testing override: env "
        "TENCHECK_SLEEVE_BAND = 0/off/false turns it off, 1/on/true turns it on. "
        "Python reference: rules_precheck.first_failing_reason reads card_like.sleeve_band as a "
        "measured input; the band measurement itself lives only in card-locator.ts (documented gap)."
    ),
}

# Enclosed-object veto floor (assumption, Grading Lead 2026-12-07). OFF by default.
ENCLOSED_VETO_FLOOR = {
    "enabled": False,
    "full_support": 0.75,
    "applies_to": ["enclosedByObject"],
    "definition": (
        "Veto-only floor for enclosedByObject (card-locator.ts): the enclosing quad's weakest side "
        "must be an edge over full_support of its full length (t 0.05-0.95) before it can veto a "
        "card. The walk-out path that adopts an enclosing card-shaped quad still uses 0.60. Default "
        "is this section's enabled flag (false): the code uses the existing 0.60 enclosing floor "
        "(ENCLOSING_FULL_SUPPORT). TENCHECK_ENCLOSED_VETO_FLOOR, when set, overrides enabled in both "
        "directions (1/on/true/yes turns the 0.75 floor on; 0/off/false/no off). Real enclosing "
        "objects measure 0.81-1.0; "
        "background-texture phantoms 0.50-0.64 (q72 app encode)."
    ),
    "status": "assumption",
    "interpretation": True,
    "source_url": "tencheck:design-assumption",
    "checked_date": "2026-12-07",
    "notes": (
        "assumption, Grading Lead 2026-12-07. Veto-only floor of 0.75, default OFF via "
        "enclosed_veto_floor.enabled (false). Testing override: env TENCHECK_ENCLOSED_VETO_FLOOR = "
        "1/on/true/yes turns it on, 0/off/false/no turns it off; unset uses the JSON enabled value. "
        "Do not enable in production without a separate owner approval. Known gap: enclosedByObject "
        "has no Python port; it lives only in card-locator.ts. The Python reference "
        "(precheck_reference.py) documents the gap and does not implement it."
    ),
}

# 2026-12-05 (PR #27, Grading Lead review of 0f264a4e): resolution and native_density lowered.
_RESOLUTION_DATE = "2026-12-05"
_RESOLUTION_NOTE = (
    "TenCheck engineer assumption, pending Grading Lead calibration on real photos. Derivation: "
    "1200 px is a card at about 50% of a 2400 px upload (the new upload size), i.e. 13.5 px/mm; "
    "native_density = 1200 / 88.9 = 13.498, floored to 13.49 so the two rules agree at exactly 1200 px. "
    "Eval sample: PR #27 eval-results.md, 66 items (39 gradeable cards; synthetic composites of real "
    "card scans on wood, cloth and plain surfaces, at 1600 and 2400 px). Not fitted to that set: the "
    "six small-card items (card 35-50% of the frame) still retake under 1200 px."
)

RETAKE = []
for rid, cond, thr, reason in _R:
    if rid == "not_a_card":
        date = "2026-12-02"
        note = (
            "TenCheck design assumption (identity gate). Threshold 0.80 is inclusive: "
            "value true and confidence >= 0.80 may grade. Calibrate on labeled photos "
            "(loose cards vs screens, printouts, proxies, other objects, and cards in holders)."
        )
    elif rid in ("resolution", "native_density"):
        date = _RESOLUTION_DATE
        note = _RESOLUTION_NOTE
    else:
        date = D1
        note = "TenCheck design assumption; tune once labeled slabs exist (30-slab test on hold)."
    r = {"id": rid, "condition": cond, "threshold": thr, "reason": reason}
    r.update(prov("assumption", TENCHECK, date, None, note))
    if rid == "not_a_card":
        r["user_message"] = _NOT_A_CARD_USER_MESSAGE
    else:
        r["user_message"] = _PHOTO_USER_MESSAGES[rid]
    r["message_priority"] = _MESSAGE_PRIORITY.index(rid)
    RETAKE.append(r)

ALGORITHM = {
    "summary": "Deterministic. The model reports findings only; this engine computes every grade. Same input => same output.",
    "steps": [
        "1. CV pre-checks first (cv_prechecks, before any Gemini call). If findings.precheck is missing, return {status:'retake', reasons:['precheck_missing']} with no grade, subgrades, or range (fail closed). Otherwise run checks in order card_like, screen_moire, holder_plastic; the first failure returns only that check's reason_id. skip_vision_call_on_fail is true. Then the is_trading_card gate: if is_trading_card is missing, false, or has confidence below 0.80, return reasons:['not_a_card'] with no grade, subgrades, or range (inclusive: value true and confidence >= 0.80 may grade). Then the remaining retake_rules (photo-quality, borderless, centering; except range_too_wide, which is checked after the grade is computed). Any other hit => {status:'retake', reasons:[...]}; no grade.",
        "2. flags.alteration_suspected.value with confidence >= 0.80 => {status:'cannot_grade'}; no numeric grade, no N-code/AA asserted.",
        "3. Face centering = max(lr, tb) per face.",
        "4. Per attribute (centering, corners, edges, surface, cut), cap = the highest step in list order whose block passes (step 1 always passes as the floor). If centering is not_measurable (design_borderless true at confidence >= 0.90), omit centering from the cap set — do not treat it as passing 50/50.",
        "5. Base = the highest step whose grade <= min(attribute caps) and that passes ALL attributes (weakest-attribute cap). "
        "Where two steps share grade 10, the first in list order is the special label (Pristine / 10 PRI), else the second (Gem Mint / 10 GM).",
        "6. Qualifiers (PSA MK, MC) attach; a qualified card never gets a half-point.",
        "7. Half-points where half_grades.mode=='rule': base+0.5 iff unqualified, base in eligible_base_grades, centering beats the base step's "
        "front_max (and back_max if not null) by >= centering_margin_points, and exactly one non-centering attribute fails base+1 while the rest pass base+1.",
        "8. Range: point from findings as reported; high from optimistic findings; low from pessimistic findings. Then apply retake rule range_too_wide.",
    ],
    "block_pass": {
        "centering": "face value <= front_max / back_max (null = no limit). card_category=='tcg' uses centering.tcg when present. "
                     "Limits of 50 get + measurement_tolerance_points. If not_measurable, this check is skipped and centering is omitted from caps and from the half-point margin test; measured values are ignored.",
        "corners_edges": "every item severity <= max_severity; for each key k in max_counts, #items with severity >= k <= max_counts[k]; "
                         "no item type in the step's forbidden_corner_types / forbidden_edge_types.",
        "surface": "each item uses rule 'type@face' if present, else 'type', else 'default'; checked like corners with item.count as weight. "
                   "groups[]: over items whose key is listed and severity >= min_severity: sum(count) <= max_items and #distinct keys <= max_types. "
                   "Types in ignore_surface_types are skipped (they become qualifiers).",
        "cut": "index(diamond_cut) <= index(cut.max) on diamond_cut_order (only when the step has a cut block).",
    },
    "range": {
        "certain_confidence": 0.90,
        "optimistic": "centering minus uncertainty_points, and minus approx_tolerance_points on steps with approximately:true; "
                      "each finding with confidence < certain_confidence moved one severity lower.",
        "pessimistic": "centering plus uncertainty_points; each finding with confidence < certain_confidence moved one severity higher.",
        "approx_tolerance_points": 2.0,
        "measurement_tolerance_points": 0.5,
        **prov("assumption", TENCHECK, D1),
    },
    "confidence": {
        "value": "min(all finding + centering confidences), x0.85 if low != high, x0.90 if any binding block is an assumption or if centering is not_measurable. When not_measurable, centering-axis confidences are omitted and the design_borderless confidence is used instead.",
        "labels": {"high": ">= 0.85", "medium": ">= 0.70", "low": "< 0.70"},
        "unvalidated_cap": "While a grader has n < 30 official labels scored, the label is capped at 'medium' and validated:false is output.",
        **prov("assumption", TENCHECK, D1),
    },
    "output": {"status": "graded|retake|cannot_grade", "grader": "psa|sgc|cgc", "grade": "number", "label": "string",
               "range": {"low": "number", "high": "number", "confidence": "0-1", "confidence_label": "high|medium|low"},
               "caps": "per-attribute cap grade with the step's source_url and status", "qualifiers": "list", "validated": False,
               "disclaimer": "Not a PSA, CGC or SGC grade. Not affiliated with PSA/Collectors, CGC or SGC."},
}

# Result-screen labels (grader-level). Validated in test_grade_rules.py; not findings the model invents.
# Path: graders.sgc.back_centering.display_label
SGC_BACK_CENTERING_DISPLAY_LABEL = "SGC back centering: TenCheck interpretation"

