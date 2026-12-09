#!/usr/bin/env python3
"""Synthetic-image tests for uncalibrated CV pre-check reference implementations."""
import unittest
import numpy as np
from PIL import Image, ImageDraw

import precheck_reference as pr
from rules_engine import load
from rules_precheck import first_failing_reason

RULES = load()


def rgb_of(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB"), dtype=np.float64)


def bordered_rectangle() -> tuple[np.ndarray, float, float, list]:
    """A printed card-like rectangle on a dark background, with a border and ink."""
    w, h = 440, 616
    pad = 50
    img = Image.new("RGB", (w + 2 * pad, h + 2 * pad), (28, 28, 28))
    d = ImageDraw.Draw(img)
    x0, y0 = pad, pad
    d.rectangle([x0, y0, x0 + w, y0 + h], fill=(246, 244, 238), outline=(16, 16, 16), width=20)
    d.rectangle([x0 + 20, y0 + 20, x0 + w - 20, y0 + h - 20], fill=(60, 120, 80))
    # irregular ink, not a periodic ruling
    rng = np.random.default_rng(2)
    pal = [(200, 40, 40), (40, 40, 170), (200, 180, 40), (20, 90, 50)]
    for i in range(14):
        x = int(x0 + 30 + rng.integers(0, w - 90))
        y = int(y0 + 40 + rng.integers(0, h - 90))
        d.rectangle([x, y, x + int(rng.integers(18, 80)), y + int(rng.integers(14, 60))], fill=pal[i % 4])
    quad = [(x0, y0), (x0 + w, y0), (x0 + w, y0 + h), (x0, y0 + h)]
    return rgb_of(img), float(w), float(h), quad


def sinusoid_grid(freq=18.0, size=512, oned=False, amp=40.0) -> np.ndarray:
    y, x = np.mgrid[0:size, 0:size]
    if oned:
        z = 128 + 2 * amp * np.sin(2 * np.pi * freq * x / size)
    else:
        z = 128 + amp * np.sin(2 * np.pi * freq * x / size) + amp * np.sin(2 * np.pi * freq * y / size)
    z = np.clip(z, 0, 255)
    return np.stack([z, z, z], axis=-1)


def rainbow_banding(size=512, cycles=3.0) -> np.ndarray:
    y, x = np.mgrid[0:size, 0:size]
    phase = 2 * np.pi * x / size * cycles + 2 * np.pi * y / size * 1.2
    return np.stack([
        np.clip(128 + 80 * np.sin(phase), 0, 255),
        np.clip(128 + 80 * np.sin(phase + 2), 0, 255),
        np.clip(128 + 80 * np.sin(phase + 4), 0, 255),
    ], axis=-1)


def card_with_hotspot() -> tuple[np.ndarray, list]:
    rgb, w, h, quad = bordered_rectangle()
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    # one compact bright spot on the face, not a side band
    cx, cy = quad[0][0] + w * 0.4, quad[0][1] + h * 0.4
    d.ellipse([cx - 14, cy - 14, cx + 14, cy + 14], fill=(255, 255, 255))
    return rgb_of(img), quad


def double_frame_with_edge_highlights() -> tuple[np.ndarray, list]:
    """Toploader-like: outer rigid frame, inner card edge, specular bands on the rim."""
    iw, ih = 400, 560
    wall = 28
    pad = 40
    W, H = iw + 2 * wall + 2 * pad, ih + 2 * wall + 2 * pad
    img = Image.new("RGB", (W, H), (20, 20, 20))
    d = ImageDraw.Draw(img)
    ox0, oy0 = pad, pad
    ox1, oy1 = pad + iw + 2 * wall, pad + ih + 2 * wall
    ix0, iy0 = ox0 + wall, oy0 + wall
    ix1, iy1 = ox1 - wall, oy1 - wall
    # outer plastic (slightly cool gray)
    d.rectangle([ox0, oy0, ox1, oy1], fill=(170, 175, 180), outline=(210, 215, 220), width=3)
    # inner card
    d.rectangle([ix0, iy0, ix1, iy1], fill=(240, 236, 220), outline=(25, 25, 25), width=6)
    d.rectangle([ix0 + 20, iy0 + 20, ix1 - 20, iy1 - 20], fill=(50, 110, 160))
    # specular bands along the four holder edges (long thin, not a spot)
    for x0, y0, x1, y1 in (
        (ox0 + 2, oy0 + 2, ox1 - 2, oy0 + 6),
        (ox0 + 2, oy1 - 6, ox1 - 2, oy1 - 2),
        (ox0 + 2, oy0 + 2, ox0 + 6, oy1 - 2),
        (ox1 - 6, oy0 + 2, ox1 - 2, oy1 - 2),
    ):
        d.rectangle([x0, y0, x1, y1], fill=(255, 255, 255))
    # inner card quad (what CV would fit if it found the card, not the holder)
    quad = [(ix0, iy0), (ix1, iy0), (ix1, iy1), (ix0, iy1)]
    return rgb_of(img), quad


def printed_inner_border_frame() -> tuple[np.ndarray, list]:
    """A loose card whose only second rectangle is a printed inner border / art box.

    The fitted quad is the outer stock edge. The inner frame sits inside the card
    and must not count as double_outline.
    """
    rgb, _w, _h, quad = bordered_rectangle()
    return rgb, quad


def card_on_cloth_over_table() -> tuple[np.ndarray, list]:
    """Bare card on a dark cloth that touches the top of the frame, pink table at the sides."""
    W, H = 600, 800
    img = Image.new("RGB", (W, H), (214, 72, 118))
    d = ImageDraw.Draw(img)
    d.rectangle([12, 0, W - 12, H - 40], fill=(16, 14, 18))
    ix0, iy0, ix1, iy1 = 70, 50, 530, 690
    d.rectangle([ix0, iy0, ix1, iy1], fill=(236, 228, 210), outline=(20, 20, 20), width=8)
    d.rectangle([ix0 + 28, iy0 + 28, ix1 - 28, iy1 - 28], fill=(30, 50, 120))
    return rgb_of(img), [(ix0, iy0), (ix1, iy0), (ix1, iy1), (ix0, iy1)]


def card_with_edge_glare() -> tuple[np.ndarray, list]:
    """Loose card (printed inner border) plus long white glare along two edges.

    After the holder-margin tighten this must stay under the holder threshold even
    though edge_specular_bands may fire, and even though the old double_outline
    definition would also have fired on the inner frame.
    """
    rgb, w, h, quad = bordered_rectangle()
    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    x0, y0 = quad[0]
    x1, y1 = quad[2]
    # long thin white bands along the top and left card edges (a glare streak, not a holder rim)
    d.rectangle([x0, y0, x1, y0 + 4], fill=(255, 255, 255))
    d.rectangle([x0, y0, x0 + 4, y1], fill=(255, 255, 255))
    return rgb_of(img), quad


class PrecheckReference(unittest.TestCase):
    def test_bordered_rectangle_passes_card_like(self):
        rgb, w, h, _quad = bordered_rectangle()
        m = pr.measure_card_like(rgb, w, h, True)
        self.assertTrue(m["quad_detected"])
        self.assertLess(m["aspect_error_pct"], 20.0)
        self.assertFalse(pr.card_like_fails(m, RULES), m)
        # and it is not a screen / holder by itself when measured on this crop
        sm = pr.measure_screen_moire(rgb)
        self.assertFalse(pr.screen_moire_fails(sm, RULES), sm)

    def test_fine_2d_sinusoid_grid_fails_screen_moire(self):
        m = pr.measure_screen_moire(sinusoid_grid(18))
        self.assertGreater(m["grid_score"], 0.06, m)
        self.assertTrue(pr.screen_moire_fails(m, RULES), m)

    def test_low_frequency_rainbow_banding_passes_screen_moire(self):
        m = pr.measure_screen_moire(rainbow_banding())
        self.assertLessEqual(m["grid_score"], 0.06, m)
        self.assertFalse(pr.screen_moire_fails(m, RULES), m)

    def test_single_bright_spot_passes_holder_plastic(self):
        rgb, quad = card_with_hotspot()
        m = pr.measure_holder_plastic(rgb, quad)
        self.assertLess(m["signal_count"], 2, m)
        self.assertFalse(pr.holder_plastic_fails(m, RULES), m)

    def test_double_frame_plus_edge_highlights_fails_holder_plastic(self):
        rgb, quad = double_frame_with_edge_highlights()
        m = pr.measure_holder_plastic(rgb, quad)
        self.assertGreaterEqual(m["signal_count"], 2, m)
        self.assertTrue(m["double_outline"], m)
        self.assertTrue(m["rigid_outer_edge"], m)
        self.assertTrue(pr.holder_plastic_fails(m, RULES), m)

    def test_printed_inner_border_frame_is_not_double_outline(self):
        rgb, quad = printed_inner_border_frame()
        m = pr.measure_holder_plastic(rgb, quad)
        self.assertFalse(m["double_outline"], m)
        self.assertFalse(m["rigid_outer_edge"], m)
        self.assertLess(m["signal_count"], 2, m)
        self.assertFalse(pr.holder_plastic_fails(m, RULES), m)

    def test_real_card_plus_edge_glare_stays_under_holder_threshold(self):
        rgb, quad = card_with_edge_glare()
        m = pr.measure_holder_plastic(rgb, quad)
        self.assertFalse(m["double_outline"], m)
        self.assertFalse(m["rigid_outer_edge"], m)
        self.assertFalse(m["slab_label"], m)
        self.assertFalse(pr.holder_plastic_fails(m, RULES), m)

    def test_bare_card_on_cloth_over_table_is_not_a_holder(self):
        """Frame-touching cloth/table lines must not count as a slab/toploader (scan 14f3f129)."""
        rgb, quad = card_on_cloth_over_table()
        m = pr.measure_holder_plastic(rgb, quad)
        self.assertFalse(m["double_outline"], m)
        self.assertFalse(m["rigid_outer_edge"], m)
        self.assertFalse(m["slab_label"], m)
        self.assertFalse(pr.holder_plastic_fails(m, RULES), m)

    def test_etched_foil_1d_scores_zero(self):
        m = pr.measure_screen_moire(sinusoid_grid(18, oned=True))
        self.assertEqual(m["grid_score"], 0.0, m)

    def test_resize_is_deterministic(self):
        rgb, *_ = bordered_rectangle()
        a = pr.resize_long_edge(rgb)
        b = pr.resize_long_edge(rgb)
        self.assertEqual(a.shape[0], 512)
        np.testing.assert_array_equal(a, b)

    def test_aspect_uses_63_5_by_88_9(self):
        self.assertAlmostEqual(pr.aspect_error_pct(63.5, 88.9), 0.0, places=6)
        # informal 63x88 is close but is not the official target
        self.assertGreater(pr.aspect_error_pct(63.0, 88.0), 0.1)

    def test_specular_bands_use_luma_not_hsv_v(self):
        h, w = 280, 200
        bleed = np.zeros((h, w, 3), dtype=np.float64)
        bleed[:] = 40
        bleed[:17, :, :] = (255, 200, 200)
        bleed[:, :17, :] = (255, 200, 200)
        white = np.zeros((h, w, 3), dtype=np.float64)
        white[:] = 40
        white[:17, :, :] = 255
        white[:, :17, :] = 255
        quad = [(0.0, 0.0), (w - 1.0, 0.0), (w - 1.0, h - 1.0), (0.0, h - 1.0)]
        y = 0.299 * 255 + 0.587 * 200 + 0.114 * 200
        self.assertLess(y, 250)
        self.assertFalse(pr._specular_bands(bleed, quad, float(w)))
        self.assertTrue(pr._specular_bands(white, quad, float(w)))

    def test_enclosed_by_object_is_a_documented_gap(self):
        doc = pr.__doc__ or ""
        self.assertIn("enclosedByObject", doc)
        self.assertIn("Known gap", doc)
        self.assertIn("no Python port", doc)
        self.assertFalse(hasattr(pr, "enclosed_by_object"))
        self.assertFalse(hasattr(pr, "enclosedByObject"))

    def test_first_failing_reason_order(self):
        pre = {
            "card_like": {"quad_detected": False, "aspect_error_pct": 50, "print_energy": 0, "colorfulness": 0},
            "screen_moire": {"grid_score": 0.5},
            "holder_plastic": {"rigid_outer_edge": True, "double_outline": True,
                               "edge_specular_bands": True, "slab_label": False, "signal_count": 3},
        }
        self.assertEqual(first_failing_reason(pre, RULES), "precheck_not_card_like")
        pre["card_like"] = {"quad_detected": True, "aspect_error_pct": 0.4, "print_energy": 15, "colorfulness": 20}
        self.assertEqual(first_failing_reason(pre, RULES), "precheck_screen")
        pre["screen_moire"] = {"grid_score": 0.01}
        self.assertEqual(first_failing_reason(pre, RULES), "precheck_holder")
        self.assertEqual(first_failing_reason(None, RULES), "precheck_missing")


if __name__ == "__main__":
    unittest.main()
