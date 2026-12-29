#!/usr/bin/env python3
"""Render a social-video caption pill as a transparent full-frame PNG.

Example:
  python3 make_caption.py \
    --text "Switch provider right in the dialog" \
    --out /tmp/opencode/demo/captions/cap2.png

The image is the same 1600x900 frame size as the video, with the pill centered
near the bottom. Pass --width/--height to match a different frame size.
"""

from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

DEFAULT_FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def parse_color(value: str) -> tuple[int, int, int]:
    parts = [int(part.strip()) for part in value.split(",")]
    if len(parts) != 3 or any(part < 0 or part > 255 for part in parts):
        raise argparse.ArgumentTypeError("color must be R,G,B in 0..255")
    return parts[0], parts[1], parts[2]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--text", required=True)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--width", type=int, default=1600)
    parser.add_argument("--height", type=int, default=900)
    parser.add_argument("--font", default=DEFAULT_FONT)
    parser.add_argument("--font-size", type=int, default=26)
    parser.add_argument("--bottom", type=int, default=38, help="gap below the pill in output pixels")
    parser.add_argument("--dot-color", type=parse_color, default=(0, 214, 198))
    parser.add_argument("--fill", type=parse_color, default=(12, 15, 17))
    parser.add_argument("--fill-alpha", type=int, default=214)
    parser.add_argument("--text-color", type=parse_color, default=(255, 255, 255))
    args = parser.parse_args()

    scale = 2
    width, height = args.width * scale, args.height * scale
    font = ImageFont.truetype(args.font, args.font_size * scale)
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    bbox = draw.textbbox((0, 0), args.text, font=font)
    text_w = bbox[2] - bbox[0]
    text_h = bbox[3] - bbox[1]
    dot = 12 * scale
    gap = 12 * scale
    pad_x = 22 * scale
    pad_y = 14 * scale
    box_w = pad_x * 2 + dot + gap + text_w
    box_h = pad_y * 2 + text_h

    cx = width // 2
    bottom = height - args.bottom * scale
    x0 = int(cx - box_w / 2)
    y0 = int(bottom - box_h)
    x1 = int(cx + box_w / 2)
    y1 = int(bottom)
    radius = box_h // 2

    draw.rounded_rectangle(
        (x0, y0, x1, y1),
        radius=radius,
        fill=(*args.fill, args.fill_alpha),
        outline=(255, 255, 255, 42),
        width=2 * scale,
    )
    dx = x0 + pad_x
    dy = y0 + (box_h - dot) // 2
    draw.ellipse((dx, dy, dx + dot, dy + dot), fill=(*args.dot_color, 255))
    tx = dx + dot + gap
    ty = y0 + pad_y - bbox[1] + (box_h - pad_y * 2 - text_h) // 2
    draw.text((tx, ty), args.text, font=font, fill=(*args.text_color, 255))

    image = image.resize((args.width, args.height), Image.Resampling.LANCZOS)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    image.save(args.out)
    print(f"{args.out}: pill {round(box_w / scale, 1)}x{round(box_h / scale, 1)} at {args.width}x{args.height}")


if __name__ == "__main__":
    main()
