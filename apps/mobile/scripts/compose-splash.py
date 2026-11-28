#!/usr/bin/env python3
"""Bake a full-bleed Nightvault splash from the placeholder mark.

Swap these three files when the icon is chosen, then re-run this script:
  apps/mobile/assets/icon.png
  apps/mobile/assets/adaptive-icon.png
  apps/mobile/assets/brand/mark.png
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ASSETS = Path(__file__).resolve().parents[1] / "assets"
MARK = ASSETS / "brand" / "mark.png"
OUT = ASSETS / "splash.png"
W, H = 1284, 2778
NAVY = (7, 11, 24, 255)


def radial(color: tuple[int, int, int], cx: int, cy: int, r: int, max_alpha: int) -> Image.Image:
    layer = Image.new("L", (W, H), 0)
    ImageDraw.Draw(layer).ellipse((cx - r, cy - r, cx + r, cy + r), fill=max_alpha)
    layer = layer.filter(ImageFilter.GaussianBlur(radius=int(r * 0.42)))
    colored = Image.new("RGBA", (W, H), (*color, 0))
    colored.putalpha(layer)
    return colored


def main() -> None:
    mark = Image.open(MARK).convert("RGBA")
    img = Image.new("RGBA", (W, H), NAVY)
    img = Image.alpha_composite(img, radial((143, 124, 255), int(W * 0.86), 40, 560, 110))
    img = Image.alpha_composite(img, radial((61, 245, 181), int(W * 0.08), int(H * 0.26), 500, 58))
    img = Image.alpha_composite(img, radial((143, 124, 255), int(W * 0.5), int(H * 0.92), 420, 48))
    size = 440
    mark_r = mark.resize((size, size), Image.Resampling.LANCZOS)
    img.paste(mark_r, ((W - size) // 2, int(H * 0.40) - size // 2), mark_r)
    img.convert("RGB").save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
