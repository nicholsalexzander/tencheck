#!/usr/bin/env python3
"""Bake Nightvault Slab Ten splash (and the Android adaptive foreground).

Chosen mark: Slab Ten. Replace these three files, then re-run this script:
  apps/mobile/assets/icon.png                 1024 RGB, no alpha (iOS)
  apps/mobile/assets/adaptive-icon.png        1024 RGBA, mark + safe-zone padding
  apps/mobile/assets/brand/mark.png           1024 Slab Ten (opaque is fine)
Vector source: apps/mobile/assets/brand/slab-ten.svg
"""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "assets"
MARK = ASSETS / "brand" / "mark.png"
ICON = ASSETS / "icon.png"
ADAPTIVE = ASSETS / "adaptive-icon.png"
OUT = ASSETS / "splash.png"
FONT_SEMI = ASSETS / "fonts" / "Geist-SemiBold.ttf"
FONT_MED = ASSETS / "fonts" / "Geist-Medium.ttf"
W, H = 1284, 2778
NAVY = (7, 11, 24, 255)
# Android adaptive: 66dp safe zone inside 108dp canvas.
SAFE_RATIO = 66 / 108
# Outer slab in the 1024 viewBox (marks.mjs markSlabTen).
SLAB = (214, 118, 214 + 596, 118 + 788)
SLAB_RADIUS = 58


def radial(color: tuple[int, int, int], cx: int, cy: int, r: int, max_alpha: int) -> Image.Image:
    layer = Image.new("L", (W, H), 0)
    ImageDraw.Draw(layer).ellipse((cx - r, cy - r, cx + r, cy + r), fill=max_alpha)
    layer = layer.filter(ImageFilter.GaussianBlur(radius=int(r * 0.42)))
    colored = Image.new("RGBA", (W, H), (*color, 0))
    colored.putalpha(layer)
    return colored


def rounded_slab_mask(size: int = 1024, pad: int = 8) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    box = (SLAB[0] - pad, SLAB[1] - pad, SLAB[2] + pad, SLAB[3] + pad)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=SLAB_RADIUS + pad, fill=255)
    return mask


def extract_slab(icon: Image.Image) -> Image.Image:
    src = icon.convert("RGBA")
    hard = rounded_slab_mask()
    glow = hard.filter(ImageFilter.GaussianBlur(18))
    combined = ImageChops.lighter(hard, glow)
    slab = Image.new("RGBA", src.size, (0, 0, 0, 0))
    slab.paste(src, (0, 0), combined)
    bbox = combined.getbbox()
    if bbox is None:
        raise SystemExit("slab mask is empty")
    return slab.crop(bbox)


def bake_adaptive(icon: Image.Image) -> None:
    """Mark-only foreground with Android adaptive safe-zone padding on transparent."""
    cropped = extract_slab(icon)
    safe = int(1024 * SAFE_RATIO)
    scale = min(safe / cropped.width, safe / cropped.height)
    nw, nh = max(1, int(cropped.width * scale)), max(1, int(cropped.height * scale))
    fitted = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    out.paste(fitted, ((1024 - nw) // 2, (1024 - nh) // 2), fitted)
    out.save(ADAPTIVE, "PNG", optimize=True)
    print(f"wrote {ADAPTIVE} {out.size} {out.mode}")


def bake_splash(mark: Image.Image) -> None:
    img = Image.new("RGBA", (W, H), NAVY)
    img = Image.alpha_composite(img, radial((143, 124, 255), int(W * 0.86), 40, 560, 110))
    img = Image.alpha_composite(img, radial((61, 245, 181), int(W * 0.08), int(H * 0.26), 500, 58))
    img = Image.alpha_composite(img, radial((143, 124, 255), int(W * 0.5), int(H * 0.92), 420, 48))

    slab = extract_slab(mark)
    target_h = 780
    scale = target_h / slab.height
    nw, nh = int(slab.width * scale), int(slab.height * scale)
    mark_r = slab.resize((nw, nh), Image.Resampling.LANCZOS)
    mx = (W - nw) // 2
    my = int(H * 0.38) - nh // 2
    img.paste(mark_r, (mx, my), mark_r)
    size = nh

    draw = ImageDraw.Draw(img)
    title = ImageFont.truetype(str(FONT_SEMI), 88)
    kicker = ImageFont.truetype(str(FONT_MED), 44)
    ten, check = "Ten", "Check"
    ten_w = draw.textlength(ten, font=title)
    check_w = draw.textlength(check, font=title)
    total = ten_w + check_w
    tx = (W - total) / 2
    ty = my + size - 8
    draw.text((tx, ty), ten, font=title, fill=(243, 246, 255, 255))
    draw.text((tx + ten_w, ty), check, font=title, fill=(61, 245, 181, 255))
    sub = "AI CARD PRE-GRADER"
    tracking = 6.0
    widths = [draw.textlength(ch, font=kicker) for ch in sub]
    sub_w = sum(widths) + tracking * (len(sub) - 1)
    sx = (W - sub_w) / 2
    sy = ty + 108
    x = sx
    for ch, cw in zip(sub, widths):
        draw.text((x, sy), ch, font=kicker, fill=(154, 163, 194, 255))
        x += cw + tracking

    img.convert("RGB").save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT} {img.size}")


def main() -> None:
    source = MARK if MARK.exists() else ICON
    mark = Image.open(source)
    icon = Image.open(ICON) if ICON.exists() else mark
    bake_adaptive(icon)
    bake_splash(mark)


if __name__ == "__main__":
    main()
