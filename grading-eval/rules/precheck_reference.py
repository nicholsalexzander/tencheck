"""Uncalibrated reference implementations of the three CV pre-checks.

Web and mobile TypeScript must compute identical numbers. The algorithms,
normalization, and rounding are specified here and in cv_prechecks in
grade-rules.json. Thresholds are TenCheck design assumptions; calibrate
on labeled photos. A false reject of a real card is worse than a missed
non-card, because Gemini's is_trading_card gate still backs this up.

This module is labeled uncalibrated. It is not a grade and never invents a score.

Known gap: enclosedByObject (card-locator.ts) has no Python port. It is not implemented here.
The TypeScript locator uses a veto-only enclosing floor of 0.75 when grade-rules.json
`enclosed_veto_floor.enabled` is true (default false). TENCHECK_ENCLOSED_VETO_FLOOR, when set,
overrides that JSON flag in both directions (1/on/true/yes on; 0/off/false/no off).
See grade-rules.json `enclosed_veto_floor`.
"""
from __future__ import annotations

import json
import os
from typing import Any, Iterable, Optional

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))

# --- constants (also recorded in grade-rules.json) ---
LONG_EDGE_PX = 512
LUMA_WEIGHTS = (0.299, 0.587, 0.114)  # Rec.601 on sRGB 0-255
CARD_MM = (63.5, 88.9)  # same target as retake_rules.aspect, not informal 63x88
TARGET_ASPECT = CARD_MM[0] / CARD_MM[1]
INTERIOR_INSET_FRAC = 0.05
MOIRE_R_LOW = 16.0  # cycles per image; ignores low-frequency holo banding
MOIRE_R_HIGH_FRAC = 0.9  # of min(h, w)/2
MOIRE_MIN_ANGLE_DEG = 60.0
MOIRE_MAX_ANGLE_DEG = 120.0
HOLDER_SCALE_LONG_PX = 512  # scale the photo so the fitted-quad long side is 512
ROUND_ASPECT = 4
ROUND_SCORE = 6

# Fail-closed defaults when a measurement cannot be computed
FAIL_CLOSED_CARD_LIKE = {
    "quad_detected": False,
    "aspect_error_pct": 999.0,
    "print_energy": 0.0,
    "colorfulness": 0.0,
}
FAIL_CLOSED_SCREEN = {"grid_score": 1.0}
FAIL_CLOSED_HOLDER = {
    "rigid_outer_edge": False,
    "double_outline": False,
    "edge_specular_bands": False,
    "slab_label": False,
    "signal_count": 0,
}


def load_rules(path: Optional[str] = None) -> dict:
    p = path or os.path.join(HERE, "grade-rules.json")
    with open(p, encoding="utf-8") as fh:
        return json.load(fh)


def precheck_section(rules: Optional[dict] = None) -> dict:
    return (rules or load_rules())["cv_prechecks"]


# ---------- color / resize (identical on every port) ----------

def as_rgb_float(image: np.ndarray) -> np.ndarray:
    """HxWx3 float64 in 0-255 sRGB. Accepts HxW (copied to 3 channels) or HxWx3."""
    arr = np.asarray(image, dtype=np.float64)
    if arr.ndim == 2:
        arr = np.stack([arr, arr, arr], axis=-1)
    if arr.ndim != 3 or arr.shape[2] < 3:
        raise ValueError("expected an HxW or HxWx3 image")
    return arr[..., :3]


def luma(rgb: np.ndarray) -> np.ndarray:
    """Rec.601 luma, 0-255 float64: 0.299 R + 0.587 G + 0.114 B."""
    rgb = as_rgb_float(rgb)
    wr, wg, wb = LUMA_WEIGHTS
    return wr * rgb[..., 0] + wg * rgb[..., 1] + wb * rgb[..., 2]


def _integral_1d(a: np.ndarray) -> np.ndarray:
    """Cumulant along axis 0: c[0]=0, c[k] = sum(a[0:k])."""
    z = np.zeros((1,) + a.shape[1:], dtype=np.float64)
    return np.concatenate([z, np.cumsum(a, axis=0)], axis=0)


def _sample_prefix(c: np.ndarray, a: np.ndarray, x: np.ndarray) -> np.ndarray:
    """Integral from 0 to x (continuous), x in [0, n], broadcast over trailing dims."""
    n = a.shape[0]
    x = np.clip(np.asarray(x, dtype=np.float64), 0, n)
    i = np.floor(x).astype(np.int64)
    f = x - i
    # c[i] sums a[0:i]; add f * a[i] when i < n
    base = c[i]
    i_clamped = np.minimum(i, n - 1)
    extra = np.where(i < n, f, 0.0)
    # extra needs to broadcast over a[i]'s trailing dims
    shape = extra.shape + (1,) * (a.ndim - 1)
    return base + extra.reshape(shape) * a[i_clamped]


def resize_1d(a: np.ndarray, n_out: int) -> np.ndarray:
    """Area-average resize along axis 0. a[k] covers the unit interval [k, k+1)."""
    n = a.shape[0]
    if n_out == n:
        return np.asarray(a, dtype=np.float64).copy()
    c = _integral_1d(np.asarray(a, dtype=np.float64))
    edges = np.linspace(0.0, n, n_out + 1)
    left = _sample_prefix(c, np.asarray(a, dtype=np.float64), edges[:-1])
    right = _sample_prefix(c, np.asarray(a, dtype=np.float64), edges[1:])
    width = (edges[1:] - edges[:-1]).reshape((n_out,) + (1,) * (a.ndim - 1))
    return (right - left) / np.maximum(width, 1e-12)


def resize_area(rgb: np.ndarray, out_w: int, out_h: int) -> np.ndarray:
    """Area-average (box) resample of an HxWxC image to out_h x out_w.

    Source pixel (x, y) covers [x, x+1) × [y, y+1) in continuous coordinates.
    Destination pixel (ox, oy) covers
      [ox * src_w / out_w, (ox+1) * src_w / out_w)
      × [oy * src_h / out_h, (oy+1) * src_h / out_h).
    Its value is the area-weighted mean of that rectangle. Separable: first
    along x (width), then along y (height).
    """
    src = as_rgb_float(rgb)
    h, w = src.shape[:2]
    if out_w == w and out_h == h:
        return src.copy()
    # axis 1 is width; move it to 0, resize, move back
    tmp = resize_1d(np.moveaxis(src, 1, 0), out_w)
    tmp = np.moveaxis(tmp, 0, 1)
    return resize_1d(tmp, out_h)


def resize_long_edge(rgb: np.ndarray, long_edge: int = LONG_EDGE_PX) -> np.ndarray:
    """Resize so the long edge is exactly `long_edge` px; short edge is max(1, round(long_edge * short/long))."""
    src = as_rgb_float(rgb)
    h, w = src.shape[:2]
    long = max(h, w)
    short = min(h, w)
    if h >= w:
        out_h = long_edge
        out_w = max(1, int(round(long_edge * short / long))) if long else 1
    else:
        out_w = long_edge
        out_h = max(1, int(round(long_edge * short / long))) if long else 1
    return resize_area(src, out_w, out_h)


def _inset_view(arr: np.ndarray, frac: float = INTERIOR_INSET_FRAC) -> np.ndarray:
    h, w = arr.shape[:2]
    y0 = min(int(h * frac), max(h // 2 - 1, 0))
    x0 = min(int(w * frac), max(w // 2 - 1, 0))
    y1 = max(h - y0, y0 + 1)
    x1 = max(w - x0, x0 + 1)
    return arr[y0:y1, x0:x1]


# ---------- card_like ----------

def aspect_error_pct(quad_width: float, quad_height: float) -> float:
    """Percent relative error of short/long vs 63.5/88.9 mm.

    Same formula as PR #15 card-vision.ts aspectErrorPct: width and height are
    the fitted-quad side averages with width = min(sides), height = max(sides).
    """
    short = min(float(quad_width), float(quad_height))
    long = max(float(quad_width), float(quad_height), 1.0)
    aspect = short / long
    return (abs(aspect - TARGET_ASPECT) / TARGET_ASPECT) * 100.0


def print_energy(card_region_rgb: np.ndarray, inset_frac: float = INTERIOR_INSET_FRAC) -> float:
    """Mean absolute 3x3 Laplacian of Rec.601 luma on the inset interior.

    Kernel (same as card-vision.ts): neighbors 1, center -4, no diagonals.
    The image is first area-resized to long edge 512. The 5% inset avoids the
    very edge of the quad (a border is not required; borderless art is measured
    the same way). Output is in gray levels (0-255 scale).
    """
    g = luma(resize_long_edge(card_region_rgb))
    interior = _inset_view(g, inset_frac)
    if interior.shape[0] < 3 or interior.shape[1] < 3:
        return 0.0
    k = interior
    lap = (
        k[1:-1, :-2]
        + k[1:-1, 2:]
        + k[:-2, 1:-1]
        + k[2:, 1:-1]
        - 4.0 * k[1:-1, 1:-1]
    )
    return float(np.mean(np.abs(lap)))


def colorfulness(card_region_rgb: np.ndarray, inset_frac: float = INTERIOR_INSET_FRAC) -> float:
    """Hasler–Süsstrunk colorfulness on the inset interior of the resized region.

    rg = R-G, yb = 0.5*(R+G)-B, all on 0-255.
    colorfulness = sqrt(var(rg)+var(yb)) + 0.3 * sqrt(mean(rg)^2 + mean(yb)^2)
    (population std, ddof=0). A grayscale region scores 0.
    """
    im = _inset_view(resize_long_edge(card_region_rgb), inset_frac)
    if im.size == 0:
        return 0.0
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    rg = r - g
    yb = 0.5 * (r + g) - b
    return float(np.sqrt(rg.var() + yb.var()) + 0.3 * np.sqrt(rg.mean() ** 2 + yb.mean() ** 2))


def measure_card_like(
    card_region_rgb: Optional[np.ndarray],
    quad_width: Optional[float],
    quad_height: Optional[float],
    quad_detected: bool,
) -> dict:
    if not quad_detected or card_region_rgb is None or quad_width is None or quad_height is None:
        return dict(FAIL_CLOSED_CARD_LIKE)
    return {
        "quad_detected": True,
        "aspect_error_pct": round(aspect_error_pct(quad_width, quad_height), ROUND_ASPECT),
        "print_energy": round(print_energy(card_region_rgb), ROUND_SCORE),
        "colorfulness": round(colorfulness(card_region_rgb), ROUND_SCORE),
    }


# ---------- screen_moire ----------

def _hann(n: int) -> np.ndarray:
    """Hann window of length n: 0.5 - 0.5*cos(2π i / (n-1)) for n>1, else [1]."""
    if n <= 1:
        return np.ones(n, dtype=np.float64)
    i = np.arange(n, dtype=np.float64)
    return 0.5 - 0.5 * np.cos(2.0 * np.pi * i / (n - 1))


def grid_score(card_region_rgb: np.ndarray) -> float:
    """2D pixel-grid score in [0, 1], typically near 0 for a real card.

    Steps (all on the card region, not the raw uncropped photo):
      1. Area-resize to long edge 512; Rec.601 grayscale.
      2. Subtract the mean and multiply by a separable 2D Hann window.
      3. Unnormalized 2D DFT (numpy.fft.fft2), magnitude, fftshift so DC is
         at (h//2, w//2).
      4. Annulus: radial frequency r in [16, 0.9 * min(h,w)/2] cycles/image.
         The low-frequency disk is ignored so rainbow holo banding does not
         score. Use the half-plane (x > cx, or x == cx and y > cy) so each
         conjugate pair is counted once.
      5. Local maxima in that half-annulus (value >= all 8 neighbors).
      6. Take the strongest peak P1. Among the remaining maxima, take the
         strongest P2 whose angle from P1 is in [60, 120] degrees. A single-
         direction texture (etched foil) has no such companion and scores 0.
      7. grid_score = (energy in the 3x3 neighborhood of P1 plus the 3x3 of
         P2, with overlap counted once) / (sum of magnitude in the half-annulus).

    A regular 2D sinusoid grid concentrates energy in two orthogonal peaks
    (score typically > 0.12). Natural print and holo leakage are spread out
    (typically < 0.01).
    """
    g = luma(resize_long_edge(card_region_rgb))
    h, w = g.shape
    window = _hann(h)[:, None] * _hann(w)[None, :]
    F = np.fft.fftshift(np.fft.fft2((g - g.mean()) * window))
    mag = np.abs(F)
    cy, cx = h // 2, w // 2
    yy, xx = np.ogrid[:h, :w]
    r = np.hypot(yy - cy, xx - cx)
    r_high = MOIRE_R_HIGH_FRAC * (min(h, w) / 2.0)
    annulus = (r >= MOIRE_R_LOW) & (r <= r_high)
    half = (xx > cx) | ((xx == cx) & (yy > cy))
    mask = annulus & half
    energy = float(mag[mask].sum())
    if energy <= 0:
        return 0.0
    peaks: list[tuple[float, float, int, int]] = []
    ys, xs = np.where(mask)
    for y, x in zip(ys.tolist(), xs.tolist()):
        if y == 0 or x == 0 or y == h - 1 or x == w - 1:
            continue
        v = mag[y, x]
        if v >= mag[y - 1 : y + 2, x - 1 : x + 2].max():
            ang = float(np.arctan2(y - cy, x - cx))
            peaks.append((float(v), ang, y, x))
    peaks.sort(reverse=True)
    if not peaks:
        return 0.0
    _v1, a1, y1, x1 = peaks[0]
    p2 = None
    for v, ang, y, x in peaks[1:]:
        deg = abs(((ang - a1) + np.pi) % (2 * np.pi) - np.pi) * 180.0 / np.pi
        if MOIRE_MIN_ANGLE_DEG <= deg <= MOIRE_MAX_ANGLE_DEG:
            p2 = (y, x)
            break
    if p2 is None:
        return 0.0
    acc = np.zeros_like(mag, dtype=bool)
    for y, x in ((y1, x1), p2):
        acc[max(0, y - 1) : y + 2, max(0, x - 1) : x + 2] = True
    return float(mag[acc & mask].sum() / energy)


def measure_screen_moire(card_region_rgb: Optional[np.ndarray]) -> dict:
    if card_region_rgb is None:
        return dict(FAIL_CLOSED_SCREEN)
    return {"grid_score": round(grid_score(card_region_rgb), ROUND_SCORE)}


# ---------- holder_plastic ----------

# Assumption-tagged measurement constants (mirrored on
# cv_prechecks.checks[id=holder_plastic].threshold). Justifications are in
# rules_precheck.HOLDER_PLASTIC notes and CHANGES-2026-12-02-holder-margin.md.
HOLDER_N_SAMPLES = 16
HOLDER_CORNER_INSET = 0.12
HOLDER_INNER_PEAK_ABS_FRAC = 0.01
HOLDER_GAP_FRAC_MIN = 0.018
HOLDER_GAP_FRAC_MAX = 0.25
HOLDER_GAP_STD_MAX_FRAC = 0.04
HOLDER_MIN_SIDES = 3
HOLDER_MIN_SAMPLE_FRAC = 0.5
HOLDER_OUTER_OFFSET_STD_PX = 1.5
HOLDER_BAND_PRINT_ENERGY_MAX = 12.0
HOLDER_BAND_COLORFULNESS_MAX = 15.0
HOLDER_BAND_EDGE_TRIM_FRAC = 0.15
HOLDER_PEAK_GRAD_MIN = 4.0
# Ignore an outward contour whose edge runs to the photo frame (cloth/table, not a holder).
HOLDER_FRAME_WALK_FRAC = 0.3
HOLDER_FRAME_EDGE_FRAC = 0.5
HOLDER_FRAME_STEP_PX = 2.0
HOLDER_FRAME_END_RUN = 3
HOLDER_FRAME_CORNER_PX = 16.0

DEFAULT_HOLDER_PARAMS = {
    "inner_peak_abs_frac": HOLDER_INNER_PEAK_ABS_FRAC,
    "gap_frac_min": HOLDER_GAP_FRAC_MIN,
    "gap_frac_max": HOLDER_GAP_FRAC_MAX,
    "gap_std_max_frac": HOLDER_GAP_STD_MAX_FRAC,
    "min_sides": HOLDER_MIN_SIDES,
    "band_print_energy_max": HOLDER_BAND_PRINT_ENERGY_MAX,
    "band_colorfulness_max": HOLDER_BAND_COLORFULNESS_MAX,
    "peak_grad_min": HOLDER_PEAK_GRAD_MIN,
}


def holder_measurement_params(rules: Optional[dict] = None) -> dict:
    """Read holder measurement thresholds from the shipping JSON, else defaults."""
    params = dict(DEFAULT_HOLDER_PARAMS)
    try:
        section = precheck_section(rules)
        check = next(c for c in section["checks"] if c["id"] == "holder_plastic")
        t = check.get("threshold")
        if isinstance(t, dict):
            for k, v in params.items():
                if k in t and t[k] is not None:
                    params[k] = type(v)(t[k])
    except Exception:
        pass
    return params


def _unit(vx: float, vy: float) -> tuple[float, float]:
    n = float(np.hypot(vx, vy))
    if n < 1e-9:
        return 0.0, 0.0
    return vx / n, vy / n


def _bilinear(img: np.ndarray, x: float, y: float):
    """Bilinear sample of a 2d gray image or an HxWxC image."""
    h, w = img.shape[:2]
    if h < 2 or w < 2:
        if img.ndim == 2:
            return float(img[0, 0]) if img.size else 0.0
        return img[0, 0].astype(np.float64) if img.size else np.zeros(img.shape[-1], dtype=np.float64)
    x = min(max(x, 0.0), w - 1.0000001)
    y = min(max(y, 0.0), h - 1.0000001)
    x0 = int(np.floor(x))
    y0 = int(np.floor(y))
    x1 = min(x0 + 1, w - 1)
    y1 = min(y0 + 1, h - 1)
    dx, dy = x - x0, y - y0
    w00, w10, w01, w11 = (1 - dx) * (1 - dy), dx * (1 - dy), (1 - dx) * dy, dx * dy
    if img.ndim == 2:
        return float(img[y0, x0] * w00 + img[y0, x1] * w10 + img[y1, x0] * w01 + img[y1, x1] * w11)
    return (
        img[y0, x0] * w00
        + img[y0, x1] * w10
        + img[y1, x0] * w01
        + img[y1, x1] * w11
    ).astype(np.float64)


def _hsv_v_s(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """V in 0-255 and S in 0-100, matching card-vision.ts isGlarePixel."""
    rgb = as_rgb_float(rgb)
    v = np.max(rgb, axis=-1)
    mn = np.min(rgb, axis=-1)
    s = np.where(v == 0, 0.0, (v - mn) / np.maximum(v, 1e-12) * 100.0)
    return v, s


def _quad_sides(quad: Iterable[tuple[float, float]]) -> list[tuple[tuple[float, float], tuple[float, float]]]:
    pts = list(quad)
    if len(pts) != 4:
        raise ValueError("fitted quad must have 4 points (TL, TR, BR, BL)")
    return [(pts[i], pts[(i + 1) % 4]) for i in range(4)]


def _side_length(a: tuple[float, float], b: tuple[float, float]) -> float:
    return float(np.hypot(b[0] - a[0], b[1] - a[1]))


def _outward_normal(a: tuple[float, float], b: tuple[float, float], centroid: tuple[float, float]) -> tuple[float, float]:
    dx, dy = b[0] - a[0], b[1] - a[1]
    # a perpendicular; pick the one pointing away from the centroid
    nx, ny = _unit(dy, -dx)
    mx, my = (a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0
    if (mx - centroid[0]) * nx + (my - centroid[1]) * ny < 0:
        nx, ny = -nx, -ny
    return nx, ny


def _scale_photo_to_quad(rgb: np.ndarray, quad: list[tuple[float, float]]) -> tuple[np.ndarray, list[tuple[float, float]], float]:
    """Scale the photo so the fitted-quad long side is HOLDER_SCALE_LONG_PX."""
    sides = [_side_length(quad[i], quad[(i + 1) % 4]) for i in range(4)]
    long = max(sides) if sides else 1.0
    scale = HOLDER_SCALE_LONG_PX / max(long, 1e-9)
    h, w = rgb.shape[:2]
    out_w = max(1, int(round(w * scale)))
    out_h = max(1, int(round(h * scale)))
    scaled = resize_area(rgb, out_w, out_h)
    # mapping: x' = x * out_w / w  (area resize uses full image mapping)
    sx, sy = out_w / w, out_h / h
    q2 = [(p[0] * sx, p[1] * sy) for p in quad]
    min_side = min(
        _side_length(q2[i], q2[(i + 1) % 4]) for i in range(4)
    )
    return scaled, q2, min_side


def _profile(gray: np.ndarray, x: float, y: float, nx: float, ny: float, t0: float, t1: float) -> tuple[np.ndarray, np.ndarray]:
    """Luma samples from t0 to t1 (pixels along the normal), 1 px steps."""
    if t1 <= t0:
        return np.zeros(0), np.zeros(0)
    n = int(np.floor(t1 - t0)) + 1
    ts = t0 + np.arange(n, dtype=np.float64)
    vals = np.array([_bilinear(gray, x + nx * t, y + ny * t) for t in ts], dtype=np.float64)
    return ts, vals


def _grad_peaks(ts: np.ndarray, vals: np.ndarray, min_grad: float = HOLDER_PEAK_GRAD_MIN) -> list[tuple[float, float]]:
    """(t, |dL|) local maxima of abs(diff(vals)). t is the midpoint between samples."""
    if len(vals) < 3:
        return []
    g = np.abs(np.diff(vals))
    tg = 0.5 * (ts[:-1] + ts[1:])
    out = []
    for i in range(1, len(g) - 1):
        if g[i] >= g[i - 1] and g[i] >= g[i + 1] and g[i] >= min_grad:
            out.append((float(tg[i]), float(g[i])))
    out.sort(key=lambda p: p[1], reverse=True)
    return out


def _colorfulness_raw(rgb: np.ndarray) -> float:
    """Hasler–Süsstrunk on a patch, no 512 resize and no interior inset."""
    if rgb.size == 0:
        return 0.0
    rgb = as_rgb_float(rgb)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    rg = r - g
    yb = 0.5 * (r + g) - b
    std_rg, std_yb = float(rg.std()), float(yb.std())
    mean_rg, mean_yb = float(rg.mean()), float(yb.mean())
    return float(np.sqrt(std_rg ** 2 + std_yb ** 2) + 0.3 * np.sqrt(mean_rg ** 2 + mean_yb ** 2))


def _laplacian_energy(rgb: np.ndarray) -> float:
    """Mean absolute 3x3 Laplacian of Rec.601 luma (no resize)."""
    if rgb.size == 0:
        return 0.0
    g = luma(as_rgb_float(rgb))
    if g.shape[0] < 3 or g.shape[1] < 3:
        return 0.0
    k = g
    lap = (
        k[1:-1, :-2]
        + k[1:-1, 2:]
        + k[:-2, 1:-1]
        + k[2:, 1:-1]
        - 4.0 * k[1:-1, 1:-1]
    )
    return float(np.median(np.abs(lap)))


def _unwrap_band(
    rgb: np.ndarray,
    a: tuple[float, float],
    b: tuple[float, float],
    nx: float,
    ny: float,
    t0: float,
    t1: float,
    inset: float = HOLDER_CORNER_INSET,
) -> np.ndarray:
    """Sample the radial band between t0 and t1 into a rectangle (along x, radial y)."""
    if t1 <= t0:
        return np.zeros((0, 0, 3), dtype=np.float64)
    length = _side_length(a, b)
    n_along = max(8, int(round(length * (1.0 - 2 * inset))))
    n_across = max(3, int(round(t1 - t0)))
    out = np.zeros((n_across, n_along, 3), dtype=np.float64)
    for i in range(n_along):
        t = inset + (1.0 - 2 * inset) * (i + 0.5) / n_along
        x = a[0] + (b[0] - a[0]) * t
        y = a[1] + (b[1] - a[1]) * t
        for j in range(n_across):
            u = t0 + (j + 0.5) / n_across * (t1 - t0)
            out[j, i] = _bilinear(rgb, x + nx * u, y + ny * u)
    return out


def _band_is_clear_plastic(rgb: np.ndarray, a, b, nx, ny, outer_t: float, params: dict) -> bool:
    """True if the band from the card edge to the outer contour looks like clear/neutral plastic, not print."""
    trim = HOLDER_BAND_EDGE_TRIM_FRAC * outer_t
    t0, t1 = trim, outer_t - trim
    if t1 - t0 < 2.0:
        t0, t1 = 0.25 * outer_t, 0.75 * outer_t
    patch = _unwrap_band(rgb, a, b, nx, ny, t0, t1)
    energy = _laplacian_energy(patch)
    chroma = _colorfulness_raw(patch)
    return energy <= params["band_print_energy_max"] and chroma <= params["band_colorfulness_max"]


def _sample_hits_frame(x: float, y: float, h: int, w: int) -> bool:
    return x < 1 or y < 1 or x >= w - 1 or y >= h - 1


def _along_edge(gray: np.ndarray, x: float, y: float, nx: float, ny: float, peak_grad_min: float) -> bool:
    inner = _bilinear(gray, x - nx * 2, y - ny * 2)
    outer = _bilinear(gray, x + nx * 2, y + ny * 2)
    return abs(float(inner) - float(outer)) >= peak_grad_min


def _perp_holder_corner(
    gray: np.ndarray,
    x: float,
    y: float,
    nx: float,
    ny: float,
    dx: float,
    dy: float,
    peak_grad_min: float,
) -> bool:
    """True when a perpendicular holder wall is present inward from a frame-hit."""
    h, w = gray.shape
    hits = 0
    n = 0
    s = HOLDER_FRAME_STEP_PX
    while s <= HOLDER_FRAME_CORNER_PX:
        px, py = x - nx * s, y - ny * s
        if _sample_hits_frame(px, py, h, w):
            break
        n += 1
        a = _bilinear(gray, px - dx * 2, py - dy * 2)
        b = _bilinear(gray, px + dx * 2, py + dy * 2)
        if abs(float(a) - float(b)) >= peak_grad_min:
            hits += 1
        s += HOLDER_FRAME_STEP_PX
    return n >= 3 and (hits / n) >= HOLDER_FRAME_EDGE_FRAC


def _outer_line_runs_to_frame(
    gray: np.ndarray,
    a: tuple[float, float],
    b: tuple[float, float],
    nx: float,
    ny: float,
    outer_t: float,
    peak_grad_min: float,
) -> bool:
    """True when the outward contour continues to the photo frame (a background boundary).

    A holder rim that turns (a corner) before or at the frame still counts. A cloth/mat
    line that meets the frame with no perpendicular rim is ignored.
    """
    h, w = gray.shape
    a2 = (a[0] + nx * outer_t, a[1] + ny * outer_t)
    b2 = (b[0] + nx * outer_t, b[1] + ny * outer_t)
    length = _side_length(a2, b2)
    if length < 8:
        return False
    dx = (b2[0] - a2[0]) / length
    dy = (b2[1] - a2[1]) / length
    max_t = max(16.0, HOLDER_FRAME_WALK_FRAC * length)
    for direction in (1.0, -1.0):
        sx, sy = (b2[0], b2[1]) if direction > 0 else (a2[0], a2[1])
        vx, vy = direction * dx, direction * dy
        edge_hits = 0
        steps = 0
        miss_run = 0
        t = HOLDER_FRAME_STEP_PX
        while t <= max_t:
            x = sx + vx * t
            y = sy + vy * t
            if _sample_hits_frame(x, y, h, w):
                if steps < 3 or (edge_hits / steps) < HOLDER_FRAME_EDGE_FRAC:
                    return False
                prev_x, prev_y = sx + vx * (t - HOLDER_FRAME_STEP_PX), sy + vy * (t - HOLDER_FRAME_STEP_PX)
                if _perp_holder_corner(gray, prev_x, prev_y, nx, ny, vx, vy, peak_grad_min):
                    return False
                return miss_run < HOLDER_FRAME_END_RUN
            steps += 1
            if _along_edge(gray, x, y, nx, ny, peak_grad_min):
                edge_hits += 1
                miss_run = 0
            else:
                miss_run += 1
                if miss_run >= HOLDER_FRAME_END_RUN:
                    return False
            t += HOLDER_FRAME_STEP_PX
    return False


def _sides_uniform_enough(gaps: list[float], min_sides: int, std_max: float) -> bool:
    """3 of 4 sides, dropping the largest gap if 4 qualify (slab-label side may be wider)."""
    if len(gaps) < min_sides:
        return False
    vals = sorted(gaps)
    if len(vals) >= min_sides + 1:
        vals = vals[:-1]  # drop the largest (slab label / one odd side)
    if len(vals) < min_sides:
        return False
    # Use the min_sides smallest-spread subset: if we have exactly 3 after drop, use them.
    return float(np.std(vals)) <= std_max


def _double_outline_and_outer(
    rgb: np.ndarray,
    gray: np.ndarray,
    quad: list[tuple[float, float]],
    min_side: float,
    params: Optional[dict] = None,
) -> tuple[bool, bool]:
    """Holder contours must lie OUTSIDE the fitted card quad.

    The fitted quad is the inner (card) contour. A printed inner border or art
    box inside the card is never a holder edge. The outer contour must sit
    outside the card with a roughly uniform gap in a toploader/slab range, and
    the band between them must have low print energy and low colorfulness
    (clear or neutral plastic, not printed art).
    """
    params = dict(DEFAULT_HOLDER_PARAMS if params is None else params)
    cx = sum(p[0] for p in quad) / 4.0
    cy = sum(p[1] for p in quad) / 4.0
    n_samples = HOLDER_N_SAMPLES
    inset = HOLDER_CORNER_INSET
    inner_abs = params["inner_peak_abs_frac"] * min_side
    gap_min = params["gap_frac_min"] * min_side
    gap_max = params["gap_frac_max"] * min_side
    gap_std_max = params["gap_std_max_frac"] * min_side
    min_sides = int(params["min_sides"])
    # Search slightly inside the card only far enough to catch the card-edge
    # peak (AA / discretization). Do not search far enough to reach a printed
    # inner frame (~0.04 of min_side on the must_not_reject fixtures).
    t_in, t_out = -inner_abs, gap_max + inner_abs
    side_double_gaps: list[float] = []
    side_rigid_gaps: list[float] = []
    for a, b in _quad_sides(quad):
        nx, ny = _outward_normal(a, b, (cx, cy))
        hits = []
        outer_pts = []
        for k in range(n_samples):
            t = inset + (1.0 - 2 * inset) * (k + 0.5) / n_samples
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            ts, vals = _profile(gray, x, y, nx, ny, t_in, t_out)
            peaks = _grad_peaks(ts, vals, params.get("peak_grad_min", HOLDER_PEAK_GRAD_MIN))
            # Strongest peak at the fitted card edge, and the strongest peak
            # strictly outside in the toploader/slab gap range. Do not pair
            # the card edge with a weaker mid-band highlight or a numerical
            # ripple in a flat field.
            edge_peaks = [(tp, gp) for tp, gp in peaks if abs(tp) <= inner_abs]
            outer_cands = [(tp, gp) for tp, gp in peaks if gap_min <= tp <= gap_max]
            if edge_peaks and outer_cands:
                lo = edge_peaks[0][0]  # already sorted by |dL| desc
                hi = outer_cands[0][0]
                gap = hi - lo
                if gap_min <= gap <= gap_max:
                    hits.append(gap)
                    outer_pts.append(hi)
                elif outer_cands:
                    outer_pts.append(outer_cands[0][0])
            elif outer_cands:
                outer_pts.append(outer_cands[0][0])
        enough = len(hits) >= HOLDER_MIN_SAMPLE_FRAC * n_samples
        if enough and float(np.std(hits)) <= gap_std_max:
            med_gap = float(np.median(hits))
            if (not _outer_line_runs_to_frame(gray, a, b, nx, ny, med_gap, params.get("peak_grad_min", HOLDER_PEAK_GRAD_MIN))
                    and _band_is_clear_plastic(rgb, a, b, nx, ny, med_gap, params)):
                side_double_gaps.append(med_gap)
        enough_outer = len(outer_pts) >= HOLDER_MIN_SAMPLE_FRAC * n_samples
        if enough_outer and float(np.std(outer_pts)) <= HOLDER_OUTER_OFFSET_STD_PX:
            med_outer = float(np.median(outer_pts))
            if (med_outer >= gap_min
                    and not _outer_line_runs_to_frame(gray, a, b, nx, ny, med_outer, params.get("peak_grad_min", HOLDER_PEAK_GRAD_MIN))
                    and _band_is_clear_plastic(rgb, a, b, nx, ny, med_outer, params)):
                side_rigid_gaps.append(med_outer)
    double_outline = _sides_uniform_enough(side_double_gaps, min_sides, gap_std_max)
    rigid_outer_edge = _sides_uniform_enough(side_rigid_gaps, min_sides, gap_std_max)
    return double_outline, rigid_outer_edge


def _specular_bands(
    rgb: np.ndarray, quad: list[tuple[float, float]], min_side: float
) -> bool:
    _, s = _hsv_v_s(rgb)
    # Brightness on Rec.601 luma, not HSV V = max(R,G,B): JPEG ringing and 4:2:0 chroma bleed beside a
    # strong print edge push one channel of a near-white border past 250, but barely move luma.
    y = luma(rgb)
    glare = (y >= 250) & (s <= 25)
    cx = sum(p[0] for p in quad) / 4.0
    cy = sum(p[1] for p in quad) / 4.0
    band_sides = 0
    half_w = 0.06 * min_side
    for a, b in _quad_sides(quad):
        length = _side_length(a, b)
        if length < 8:
            continue
        nx, ny = _outward_normal(a, b, (cx, cy))
        # sample a strip from -half_w to +half_w along the normal, along the side
        n_along = max(8, int(round(length)))
        n_across = max(3, int(round(2 * half_w)))
        hits_along = np.zeros(n_along, dtype=bool)
        for i in range(n_along):
            t = (i + 0.5) / n_along
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            for j in range(n_across):
                u = -half_w + (j + 0.5) / n_across * (2 * half_w)
                xs, ys = x + nx * u, y + ny * u
                ix, iy = int(round(xs)), int(round(ys))
                if 0 <= iy < glare.shape[0] and 0 <= ix < glare.shape[1] and glare[iy, ix]:
                    hits_along[i] = True
                    break
        # longest run
        best = run = 0
        for h in hits_along.tolist():
            run = run + 1 if h else 0
            if run > best:
                best = run
        span = best / n_along
        # perpendicular thickness of the run: a band is long and thin
        if span >= 0.30 and best >= 8:
            band_sides += 1
    return band_sides >= 2


def _slab_label(gray: np.ndarray, quad: list[tuple[float, float]], min_side: float) -> bool:
    """Pale rectangular block just outside a short side of the card (optional signal)."""
    # short sides are the two shortest of the four
    sides = _quad_sides(quad)
    lengths = [_side_length(a, b) for a, b in sides]
    short_idx = sorted(range(4), key=lambda i: lengths[i])[:2]
    cx = sum(p[0] for p in quad) / 4.0
    cy = sum(p[1] for p in quad) / 4.0
    card_med = float(np.median(gray)) if gray.size else 0.0
    h, w = gray.shape
    for i in short_idx:
        a, b = sides[i]
        nx, ny = _outward_normal(a, b, (cx, cy))
        # rectangle from 0.02 to 0.28 * min_side outward, along the full short side
        n_along = max(8, int(round(_side_length(a, b))))
        t0, t1 = 0.02 * min_side, 0.28 * min_side
        n_out = max(4, int(round(t1 - t0)))
        vals = []
        hit_frame = False
        for p in range(n_along):
            if hit_frame:
                break
            t = (p + 0.5) / n_along
            x = a[0] + (b[0] - a[0]) * t
            y = a[1] + (b[1] - a[1]) * t
            for q in range(n_out):
                u = t0 + (q + 0.5) / n_out * (t1 - t0)
                xs, ys = x + nx * u, y + ny * u
                if _sample_hits_frame(xs, ys, h, w):
                    hit_frame = True
                    break
                vals.append(_bilinear(gray, xs, ys))
        if not vals or hit_frame:
            continue
        arr = np.asarray(vals, dtype=np.float64)
        pale = arr >= (card_med + 20.0)
        if float(pale.mean()) >= 0.40 and float(arr.mean()) >= card_med + 15.0:
            return True
    return False


def measure_holder_plastic(
    photo_rgb: Optional[np.ndarray],
    fitted_quad: Optional[Iterable[tuple[float, float]]],
    rules: Optional[dict] = None,
) -> dict:
    """Signals on the source photo (includes margin around the card). Requires a 4-point quad."""
    if photo_rgb is None or fitted_quad is None:
        return dict(FAIL_CLOSED_HOLDER)
    quad = [(float(p[0]), float(p[1])) for p in fitted_quad]
    if len(quad) != 4:
        return dict(FAIL_CLOSED_HOLDER)
    scaled, q2, min_side = _scale_photo_to_quad(as_rgb_float(photo_rgb), quad)
    gray = luma(scaled)
    params = holder_measurement_params(rules)
    double_outline, rigid_outer_edge = _double_outline_and_outer(scaled, gray, q2, min_side, params)
    edge_specular_bands = _specular_bands(scaled, q2, min_side)
    slab_label = _slab_label(gray, q2, min_side)
    signal_count = int(rigid_outer_edge) + int(double_outline) + int(edge_specular_bands) + int(slab_label)
    return {
        "rigid_outer_edge": bool(rigid_outer_edge),
        "double_outline": bool(double_outline),
        "edge_specular_bands": bool(edge_specular_bands),
        "slab_label": bool(slab_label),
        "signal_count": int(signal_count),
    }


# ---------- pass / fail (numpy-free; lives on the rules object) ----------
from rules_precheck import (  # noqa: E402
    PASSING_PRECHECK,
    card_like_fails as _card_like_fails_rules,
    first_failing_reason,
    holder_plastic_fails as _holder_fails_rules,
    screen_moire_fails as _screen_fails_rules,
)


def _check_map(rules):
    return {c["id"]: c for c in precheck_section(rules)["checks"]}


def card_like_fails(m, rules=None):
    return _card_like_fails_rules(m, _check_map(rules or load_rules())["card_like"])


def screen_moire_fails(m, rules=None):
    return _screen_fails_rules(m, _check_map(rules or load_rules())["screen_moire"])


def holder_plastic_fails(m, rules=None):
    return _holder_fails_rules(m, _check_map(rules or load_rules())["holder_plastic"])
