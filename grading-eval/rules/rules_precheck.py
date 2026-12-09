"""Top-level cv_prechecks section for grade-rules.json.

Three free, deterministic CV pre-checks (no ML). They run on the photo before
any Gemini call. Thresholds are labeled, uncalibrated TenCheck assumptions.
A false reject of a real card is worse than a missed non-card, because Gemini's
is_trading_card gate still backs this up. Calibrate on labeled photos.
"""
import math
from rules_common import TENCHECK, prov

D_PRE = "2026-12-02"

_NOTE_CALIBRATE = (
    "TenCheck design assumption, uncalibrated. Calibrate on labeled photos. "
    "A false reject of a real card is worse than a missed non-card, because "
    "Gemini's is_trading_card gate still backs this up. Values lean toward "
    "letting photos through."
)


def _p(extra_note=None):
    note = _NOTE_CALIBRATE if not extra_note else _NOTE_CALIBRATE + " " + extra_note
    return prov("assumption", TENCHECK, D_PRE, None, note)


NORM = {
    "long_edge_px": 512,
    "luma_weights": [0.299, 0.587, 0.114],
    "luma": "Rec.601 on sRGB 0-255: 0.299*R + 0.587*G + 0.114*B.",
    "resize": (
        "Area-average (box) resample implemented by precheck_reference.resize_area. "
        "Source pixel (x, y) covers [x, x+1) x [y, y+1). A destination pixel is the "
        "area-weighted mean of the source rectangle it maps to. Separable: width, then height. "
        "resize_long_edge sets the long edge to exactly 512 and the short edge to "
        "max(1, round(512 * short/long))."
    ),
    "card_mm": {"width": 63.5, "height": 88.9},
    "target_aspect": 63.5 / 88.9,
    "interior_inset_frac": 0.05,
}


CARD_LIKE = {
    "id": "card_like",
    "reason_id": "precheck_not_card_like",
    "measurement": (
        "Computed on the interior of the fitted card quad (warped or cropped to a rectangle), "
        "not by the vision model. "
        "(1) quad_detected: true iff a 4-corner outline was found. card_like does not apply the "
        "tighter retake_rules.quad residual of 2.0 px; a high residual still passes here and may "
        "later retake as 'quad'. "
        "(2) aspect_error_pct: let short = min(fitted side-average width, height), "
        "long = max(...). aspect = short/long. target = 63.5/88.9 (the same millimetres as "
        "retake_rules.aspect; informal 63x88 ≈ 0.716 is not used). "
        "aspect_error_pct = abs(aspect - target) / target * 100. This is the same formula as "
        "PR #15 aspectErrorPct. Rounded to 4 decimal places. "
        "(3) print_energy: area-resize the region to long edge 512, Rec.601 luma, inset 5% on "
        "each side, mean of the absolute 3x3 Laplacian (neighbors 1, center -4, no diagonals; "
        "same kernel as card-vision.ts). Units: gray levels on a 0-255 scale. Rounded to 6 decimals. "
        "(4) colorfulness: Hasler-Susstrunk on the same inset RGB, 0-255: "
        "rg=R-G, yb=0.5*(R+G)-B, sqrt(var(rg)+var(yb))+0.3*sqrt(mean(rg)^2+mean(yb)^2), ddof=0. "
        "Rounded to 6 decimals. A border is not required; borderless and full-art cards pass on "
        "shape plus print texture or color alone."
    ),
    "threshold": {
        "aspect_error_pct_max": 20.0,
        "print_energy_min": 1.5,
        "colorfulness_min": 3.0,
    },
    "direction": "fail_if",
    "fail_if": (
        "outline_confident is false (reason shape_reason_id) OR quad_detected is false OR aspect_error_pct > 20.0 OR "
        "(print_energy < 1.5 AND colorfulness < 3.0). Comparisons are strict on the maxima "
        "(equal to 20.0 still passes) so the boundary leans toward letting the photo through."
    ),
    "user_message": "This doesn't look like a trading card. Please photograph one real card on a plain background.",
    "shape_reason_id": "precheck_card_not_found",
    "shape_user_message": (
        "We couldn't find all four edges of the card. Take it out of any stand, sleeve or holder, "
        "lay it flat on a plain background, and keep the whole card in the frame with a little space "
        "around all four edges."
    ),
    "sleeve_reason_id": "precheck_sleeve_band",
    "sleeve_user_message": (
        "If the card is in a sleeve or holder, take it out. Otherwise, try a darker background."
    ),
    "sleeve_fail_if": (
        "outline_confident is false AND sleeve_band is true: the sleeve-band rule (grade-rules.json "
        "`sleeve_band`, ON by default) found a uniform light band between the outline and a clean "
        "card-shaped quad inside it, which a sleeve, toploader or a very light flat border all look "
        "like. Reported like shape_reason_id (after every other check passes) but with "
        "sleeve_user_message, never as 'not a trading card' and never graded. A missing sleeve_band "
        "field counts as false."
    ),
    "shape_fail_if": (
        "outline_confident is false: card-vision could not confirm a card outline with image edges on "
        "all four sides (or an edge runs on past the card's corners, e.g. the lip of a stand covering "
        "part of the card). The photo is retaken with shape_user_message, never reported as 'not a "
        "trading card' and never graded, because every measurement would come from a wrong outline. "
        "A missing outline_confident field counts as true so stored findings and goldens are unchanged. "
        "An unconfirmed outline wins over reason_id (not card-like) only when it also touches the frame "
        "(frame_margin_pct < 1, including a fallback outline that runs to the image edge). A non-card "
        "or monitor with unused border of 1% or more keeps reason_id. If screen_moire or holder_plastic "
        "fails, that check's reason is returned. Only a photo that passes those later checks gets "
        "shape_reason_id (or sleeve_reason_id)."
    ),
    "overlap": (
        "The card size 63.5 x 88.9 mm is shared with retake_rules.aspect. The tight photo-quality "
        "thresholds retake_rules.aspect (1.5% after the fitted quad) and retake_rules.quad "
        "(residual 2.0 px or not detected) are NOT reused as card_like fail limits, so they do "
        "not conflict or steal each other's reason codes. card_like only asks 'is this roughly a "
        "printed card-shaped object?': it requires quad_detected and allows 20% aspect error so "
        "slight perspective still passes. A 16:9 frame (short/long = 0.5625) is just outside 20% "
        "(0.571). Framing and occlusion stay photo-quality retakes and are not part of card_like. "
        "PR #15 card-vision.ts already reads those tight limits via retakeNum(); leave them there "
        "for the later photo-quality pass, and compute card_like from this section."
    ),
    **_p(
        "aspect_error_pct_max 20 is loose on purpose (perspective, slight tilt) and is much wider "
        "than retake_rules.aspect 1.5%. print_energy_min 1.5 and colorfulness_min 3.0 are an OR: "
        "cream vintage stock can pass on faint ink texture, dark-border or colorful art can pass "
        "on color, and a blank wall fails both."
    ),
}

SCREEN_MOIRE = {
    "id": "screen_moire",
    "reason_id": "precheck_screen",
    "measurement": (
        "Computed on the card-region interior (same long-edge-512 area resize and Rec.601 luma). "
        "Subtract the mean, apply a separable 2D Hann window "
        "(w[i] = 0.5 - 0.5*cos(2π i /(n-1)) for n>1). Unnormalized 2D DFT (numpy.fft.fft2 / "
        "equivalent), magnitude, fftshift so DC is at (h//2, w//2). Keep an annulus of radial "
        "frequency r in [16, 0.9*min(h,w)/2] cycles per image (the disk r<16 ignores low-frequency "
        "rainbow holo banding) and the half-plane x>cx or (x==cx and y>cy) so conjugates are not "
        "double-counted. Find 8-neighbor local maxima. Let P1 be the strongest. Let P2 be the "
        "strongest remaining maximum whose angle from P1 is in [60, 120] degrees (a single-direction "
        "etched-foil texture has no such companion and scores 0). grid_score is the magnitude sum "
        "in the 3x3 neighborhood of P1 plus the 3x3 of P2 (overlap counted once, bins must lie in "
        "the half-annulus) divided by the sum of magnitude in the half-annulus. Range: 0 to 1. "
        "Rounded to 6 decimals. See precheck_reference.grid_score."
    ),
    "threshold": 0.06,
    "direction": "greater_than",
    "fail_if": "grid_score > 0.06 (equal to 0.06 still passes).",
    "user_message": "This looks like a photo of a screen. Please photograph the real card, not a phone or computer display.",
    **_p(
        "0.06 is well above the spread-out spectrum of real cards and holo overlays (typically "
        "<0.01) and well below a clear 2D pixel grid (typically >0.12, even at modest contrast). "
        "1D foil scores 0 because it has no orthogonal companion. The value is conservative so "
        "print texture and halftone do not trip the gate."
    ),
}

HOLDER_THRESHOLD = {
    "min_signals": 2,
    # 1 = true. Stored as a number so the existing TS zod union (number | record<string, number>)
    # still parses this object; Engineer should treat any non-zero value as true.
    "require_outer_or_label": 1,
    # All of the following are uncalibrated TenCheck assumptions (see notes).
    "inner_peak_abs_frac": 0.01,
    "gap_frac_min": 0.018,
    "gap_frac_max": 0.25,
    "gap_std_max_frac": 0.04,
    "min_sides": 3,
    "band_print_energy_max": 12.0,
    "band_colorfulness_max": 15.0,
    "peak_grad_min": 4.0,
}

HOLDER_PLASTIC = {
    "id": "holder_plastic",
    "reason_id": "precheck_holder",
    "measurement": (
        "Computed on the source photo (must include margin around the card), not the rectified "
        "card interior, and not by the model. Scale the photo so the fitted-quad long side is 512 px "
        "(area-average resize; quad points are scaled by the same output/input size ratio). The fitted "
        "quad is the inner contour (the card). A contour inside the card is never a holder edge. Then: "
        "(1) double outline (double_outline): on each of the 4 sides, take 16 sample points inset 12% from the corners. "
        "At each point, sample Rec.601 luma along the outward normal from -inner_peak_abs_frac to "
        "+(gap_frac_max+inner_peak_abs_frac) of min_side, at 1 px steps, bilinear. Peaks need |dL| >= peak_grad_min so flat-field ripples are not edges. A sample has a "
        "holder pair only if the strongest peak at the card "
        "edge (|t| <= inner_peak_abs_frac*min_side) can be paired with the strongest peak OUTSIDE the fitted card "
        "quad with t in [gap_frac_min, gap_frac_max]*min_side. A printed inner border, art box, or "
        "any other ridge inside the card does not count. A side counts if at least half the samples "
        "have that outward pair, the gap's standard deviation is <= gap_std_max_frac*min_side, and "
        "the band between the card edge and the outer contour has print energy (median abs 3x3 "
        "Laplacian of Rec.601 luma on the unwrapped band, edges trimmed 15%) <= band_print_energy_max "
        "and Hasler-Süsstrunk colorfulness (raw patch, no 512 resize) <= band_colorfulness_max "
        "(clear or neutral plastic, not printed art). double_outline is true if at least min_sides "
        "of 4 sides count and those gaps are uniform (if 4 sides count, drop the largest gap so a "
        "wider slab-label side is allowed, then require std <= gap_std_max_frac*min_side). "
        "(2) rigid_outer_edge: true if at least min_sides of 4 sides have a consistent outward peak "
        "in the same gap range (median offset >= gap_frac_min*min_side, std <= 1.5 px) and the same "
        "clear-plastic band test passes; uniformity uses the same drop-the-largest-gap rule. This is "
        "the continuous outer rigid edge of a slab or toploader, larger than the card. A loose card's "
        "outline is the card itself, so this is false. "
        "(3) edge_specular_bands: glare pixels are Rec.601 luma >= 250 and S<=25, with luma = "
        "0.299*R + 0.587*G + 0.114*B in 0-255 and S=0 if V==0 else (V-min)/V*100 where V=max(R,G,B). "
        "JPEG ringing and 4:2:0 chroma bleed beside a strong print edge can push one channel of a "
        "near-white border past 250 without moving luma. card-vision.ts isGlarePixel is unchanged "
        "(max channel >= 250 and S<=25; used by glare_critical and GLARE_OPENING). Along each "
        "side, inspect a strip +/- 0.06*min_side around the fitted edge. A side has a band if the "
        "longest run of glare samples along the side covers at least 30% of the side and at least "
        "8 samples (a compact hotspot is not a band). edge_specular_bands is true if at least 2 sides "
        "have a band. "
        "(4) slab_label (optional): just outside a short side, in a strip 0.02-0.28*min_side outward, "
        "true if at least 40% of samples are >= the photo's median luma + 20 and the strip mean is "
        ">= median + 15 (a pale label block). An outward peak whose along-side continuation still has "
        "an edge when it meets the photo frame, and that has no perpendicular rim at that meeting "
        "point, is a cloth or mat boundary and is ignored on that side. A holder rim that turns "
        "(a corner) before or at the frame still counts. A slab-label strip that samples off the "
        "photo is ignored. "
        "signal_count is the number of those four booleans that are true. Fail if signal_count >= "
        "min_signals AND at least one of rigid_outer_edge or slab_label is true (require_outer_or_label). "
        "double_outline plus edge_specular_bands alone must not fail a loose card. A bright spot or "
        "glare alone must never fail."
    ),
    "threshold": HOLDER_THRESHOLD,
    "direction": "greater_than_or_equal",
    "fail_if": (
        "signal_count >= min_signals AND (rigid_outer_edge OR slab_label) "
        "when require_outer_or_label is set."
    ),
    "user_message": "Please take the card out of any slab or toploader and photograph the card itself.",
    **_p(
        "All numeric keys on threshold are uncalibrated TenCheck assumptions, conservative, "
        "leaning toward letting photos through. min_signals is 2 so a single glare hotspot, a "
        "single hard shadow, or a single straight edge cannot fail a loose card. "
        "require_outer_or_label is 1 (true) so double_outline plus edge_specular_bands alone "
        "cannot fail a card: one of the two required signals must be rigid_outer_edge or "
        "slab_label. A real slab or toploader almost always shows a rigid outer plastic edge "
        "and/or a label; a loose card can still show a false inner-frame ridge plus edge glare. "
        "Missing a rare holder that only trips double_outline and specular is acceptable "
        "(Gemini is_trading_card still backs this up). "
        "inner_peak_abs_frac 0.01 (~0.63 mm / ~3.7 px at a 512 long side) lets the card-edge "
        "peak sit a little off t=0 from anti-aliasing, but is too small to reach a printed "
        "inner frame (about 0.04 of min_side on the must_not_reject fixtures). "
        "gap_frac_min 0.018 (~1.14 mm on a 63.5 mm short side) is just above 1 mm, so a hairline "
        "or double-pixel halo does not count, and a tight toploader rim does. "
        "gap_frac_max 0.25 (~15.9 mm) covers typical slab side and bottom margins; a larger "
        "top-label gap is dropped by the 3-of-4 / drop-largest rule so it is not used as the "
        "uniform gap. "
        "gap_std_max_frac 0.04 (~2.5 mm) allows pocket slop and slight tilt but not an irregular "
        "art-box gap. min_sides is 3, same conservative rule as before. "
        "band_print_energy_max 12.0 (median abs Laplacian, 0-255 luma) is set above a toploader "
        "rim that includes a bright specular stripe (Engineer's reject_holder sides measure about "
        "3-9) and still below typical textured print (Engineer's interiors about 8-142; etched foil "
        "much higher). A clear or flat rim with only a thin highlight has a median near 0. Median "
        "is used so a thin specular line does not look like printed art; the 12.0 slack covers a "
        "thick highlight whose gray-to-white edge sits in the mid-band. "
        "peak_grad_min 4.0 is below a typical printed card-edge step (~5-7) and far below a "
        "holder-outer step (~100), and it ignores ~0 numerical ripples in a flat background "
        "that would otherwise pair with the card edge and look like a clear-plastic band. "
        "band_colorfulness_max 15.0 (raw Hasler-Süsstrunk) sits above a neutral plastic or table "
        "rim (~0-5) and at the bottom of cream-stock ink (~13-18), so colorful printed art in "
        "the band does not count and a slightly warm plastic rim still can. "
        "A band-vs-background color-distance test was considered and not adopted as a hard "
        "gate: some real molded rims (and our holder synthetics) are opaque gray, not table-colored."
    ),
}

MUST_NOT_REJECT = [
    {
        "case": "holo_foil",
        "how": (
            "screen_moire ignores the FFT disk below 16 cycles/image (low-frequency rainbow "
            "banding) and scores 0 when only one peak direction is present (etched or textured foil)."
        ),
    },
    {
        "case": "borderless_or_full_art",
        "how": (
            "card_like does not require a visible border. A borderless or full-art card passes on "
            "a card-shaped quad plus printed-ink texture or color in the interior."
        ),
    },
    {
        "case": "dark_or_black_borders",
        "how": (
            "print_energy and colorfulness are measured on the inset interior of the whole quad, "
            "not the border ring, so black borders do not hide colorful art or print texture."
        ),
    },
    {
        "case": "glare_or_hotspots",
        "how": (
            "holder_plastic requires two signals, and one of them must be rigid_outer_edge or "
            "slab_label, so edge glare plus a false double_outline cannot fail a loose card. A "
            "compact bright spot is not an edge specular band (a band must cover 30% of a side on "
            "at least two sides). Glare alone never fails this check. Photo-quality glare retakes "
            "may still fire later."
        ),
    },
    {
        "case": "slight_perspective_tilt",
        "how": (
            "card_like allows aspect_error_pct up to 20% on the fitted-quad short/long ratio, far "
            "looser than the 1.5% photo-quality aspect retake, so a slight tilt still passes here."
        ),
    },
    {
        "case": "off_white_or_cream_vintage_stock",
        "how": (
            "colorfulness may be low on cream stock; the card still passes if print_energy is at "
            "least 1.5 (faint ink contrast). Both floors are low on purpose."
        ),
    },
    {
        "case": "textured_or_etched_foil",
        "how": (
            "screen_moire requires two strong peaks 60-120 degrees apart. A single-direction "
            "etched-foil texture has no orthogonal companion and scores 0."
        ),
    },
]

MISSING_BLOCK = {
    "reason_id": "precheck_missing",
    "behavior": "fail_closed",
    "user_message": "We couldn't check the photo before grading. Please try taking the picture again.",
    "notes": (
        "If the findings.precheck block is missing, or a required per-check measurement object "
        "is missing, the engine returns status retake with reasons ['precheck_missing'] or the "
        "failed check's reason_id, no grade, no subgrades, and no range. Production CV must always "
        "fill the block. Real-card golden fixtures include passing measurements so existing grades "
        "stay byte-identical."
    ),
    **_p("Fail closed: a missing precheck block is a retake, not a guessed pass."),
}

POLICY = (
    "A false reject of a real card is worse than a missed non-card, because Gemini's "
    "is_trading_card gate still backs this up after the pre-checks and before grading. "
    "Thresholds are uncalibrated TenCheck assumptions; calibrate on labeled photos."
)

CV_PRECHECKS = {
    "skip_vision_call_on_fail": True,
    "policy": POLICY,
    "order": ["card_like", "screen_moire", "holder_plastic"],
    "normalization": NORM,
    "missing_block": MISSING_BLOCK,
    "checks": [CARD_LIKE, SCREEN_MOIRE, HOLDER_PLASTIC],
    "must_not_reject": MUST_NOT_REJECT,
    "input": {
        "path": "findings.precheck",
        "producer": "opencv / card-vision only; the language model never fills this block",
        "required_for_grade": True,
        "fields": {
            "card_like": [
                "quad_detected",
                "aspect_error_pct",
                "print_energy",
                "colorfulness",
                "outline_confident",
                "frame_margin_pct",
            ],
            "screen_moire": ["grid_score"],
            "holder_plastic": [
                "rigid_outer_edge",
                "double_outline",
                "edge_specular_bands",
                "slab_label",
                "signal_count",
            ],
        },
    },
    **_p(),
}


PASSING_PRECHECK = {
    "card_like": {
        "quad_detected": True,
        "aspect_error_pct": 0.4,
        "print_energy": 15.0,
        "colorfulness": 25.0,
    },
    "screen_moire": {"grid_score": 0.002},
    "holder_plastic": {
        "rigid_outer_edge": False,
        "double_outline": False,
        "edge_specular_bands": False,
        "slab_label": False,
        "signal_count": 0,
    },
}


def _checks_by_id(section):
    return {c["id"]: c for c in section["checks"]}


def card_like_shape_failed(m):
    """outline_confident is optional; only an explicit False is a shape failure."""
    return m.get("outline_confident") is False


# Same cutoff as card-vision FRAME_TOUCH_MARGIN_PCT / cv-prechecks CARD_LIKE_FRAME_TOUCH_PCT.
CARD_LIKE_FRAME_TOUCH_PCT = 1


def frame_margin_pct_from_quad(quad, image_w, image_h):
    """Min unused border around a quad, as a percent of min(image_w, image_h)."""
    if not quad or image_w <= 0 or image_h <= 0:
        return 0.0
    xs = [p[0] if isinstance(p, (list, tuple)) else p["x"] for p in quad]
    ys = [p[1] if isinstance(p, (list, tuple)) else p["y"] for p in quad]
    margin_px = min(min(xs), min(ys), image_w - 1 - max(xs), image_h - 1 - max(ys))
    return max(0.0, margin_px) / min(image_w, image_h) * 100.0


def card_like_touches_frame(m):
    """True when the measured outline runs to the photo edge (margin < 1%). Missing field is false."""
    v = m.get("frame_margin_pct")
    if not isinstance(v, (int, float)):
        return False
    return v < CARD_LIKE_FRAME_TOUCH_PCT


def card_like_sleeve_band(m):
    """sleeve_band is optional; only an explicit True on an unconfirmed outline is a sleeve-band hit."""
    return m.get("sleeve_band") is True


def card_like_fails(m, check):
    return card_like_shape_failed(m) or card_like_measure_fails(m, check)


def card_like_measure_fails(m, check):
    """card_like on the measurements alone (quad, aspect, print), ignoring outline_confident."""
    t = check["threshold"]
    if not m.get("quad_detected"):
        return True
    if float(m.get("aspect_error_pct", 999)) > t["aspect_error_pct_max"]:
        return True
    if float(m.get("print_energy", 0)) < t["print_energy_min"] and float(m.get("colorfulness", 0)) < t["colorfulness_min"]:
        return True
    return False


def screen_moire_fails(m, check):
    return float(m.get("grid_score", 1.0)) > check["threshold"]


def holder_plastic_fails(m, check):
    t = check["threshold"]
    if isinstance(t, dict):
        min_signals = int(t.get("min_signals", 2))
        require = bool(t.get("require_outer_or_label", 1))
    else:
        min_signals = int(t)
        require = True
    if int(m.get("signal_count", 0)) < min_signals:
        return False
    if require and not (m.get("rigid_outer_edge") or m.get("slab_label")):
        return False
    return True


_TESTERS = {
    "card_like": card_like_fails,
    "screen_moire": screen_moire_fails,
    "holder_plastic": holder_plastic_fails,
}


CHEAP_CV_SKIP_IDS = ("resolution", "native_density", "occlusion")


def cheap_cv_skip_reasons(photos, rules):
    """Photo-quality retakes that do not need Gemini.

    Hybrid skips the vision call when any of these fire; reason codes and copy stay
    the photo-quality ids (resolution, native_density, occlusion), not precheck_*.
    Formulas match rules_engine.retake_reasons (Math.round via floor(x+0.5)).
    """
    thresholds = {x["id"]: x["threshold"] for x in rules["retake_rules"]}
    out = []
    for p in photos or []:
        if math.floor(p["card_long_side_px"] + 0.5) < thresholds["resolution"]:
            out.append("resolution")
        if p["native_px_per_mm"] < thresholds["native_density"]:
            out.append("native_density")
        if p.get("occlusion"):
            out.append("occlusion")
    return sorted(set(out))


def first_failing_reason(precheck, rules):
    """Return the first failing pre-check reason_id, precheck_missing, or None if all pass."""
    section = rules["cv_prechecks"]
    if not isinstance(precheck, dict):
        return section["missing_block"]["reason_id"]
    cmap = _checks_by_id(section)
    order = section.get("order") or [c["id"] for c in section["checks"]]
    # An unconfirmed outline that runs to the frame edge (frame_margin_pct < 1) is
    # "couldn't find the card edges" (shape_reason_id), even when aspect/print would
    # also fail. A non-card or monitor with space around the outline keeps not_card_like
    # (measure fails first). A screen or a card in a holder still keeps its own reason
    # after card_like. Missing outline_confident or frame_margin_pct keeps stored goldens.
    deferred = None
    for cid in order:
        check = cmap[cid]
        block = precheck.get(cid)
        if not isinstance(block, dict):
            return check["reason_id"]
        if cid == "card_like":
            shape_failed = card_like_shape_failed(block)

            def defer_shape():
                nonlocal deferred
                if not check.get("shape_reason_id"):
                    return check["reason_id"]
                deferred = check["shape_reason_id"]
                if card_like_sleeve_band(block) and check.get("sleeve_reason_id"):
                    deferred = check["sleeve_reason_id"]
                return None

            if shape_failed and card_like_touches_frame(block):
                early = defer_shape()
                if early:
                    return early
                continue
            if card_like_measure_fails(block, check):
                return check["reason_id"]
            if shape_failed:
                early = defer_shape()
                if early:
                    return early
            continue
        if _TESTERS[cid](block, check):
            return check["reason_id"]
    return deferred
