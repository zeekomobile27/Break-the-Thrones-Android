#!/usr/bin/env python3
"""Pack the approved four-panel transparent banner source into equal 4-frame cells."""
from pathlib import Path
from PIL import Image, ImageChops
import argparse

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art/source/phase4/royal_banner_animation_strip_v2.png"
TARGET = ROOT / "app/src/main/assets/scene/flags/royal_banner_frames.webp"
FRAME_COUNT = 4
SOURCE_FRAME_W = 543
# Fixed common crop encloses every cloth pose with stable left attachment and baseline.
CROP = (57, 209, 514, 500)  # 457 × 291 px within each generated frame

with Image.open(SOURCE) as raw:
    image = raw.convert("RGBA")
if image.size != (SOURCE_FRAME_W * FRAME_COUNT, 724):
    raise SystemExit(f"unexpected source size: {image.size}; expected {(SOURCE_FRAME_W * FRAME_COUNT, 724)}")
left, top, right, bottom = CROP
frame_w, frame_h = right - left, bottom - top
atlas = Image.new("RGBA", (frame_w * FRAME_COUNT, frame_h), (0, 0, 0, 0))
for index in range(FRAME_COUNT):
    frame = image.crop((index * SOURCE_FRAME_W + left, top, index * SOURCE_FRAME_W + right, bottom))
    atlas.alpha_composite(frame, (index * frame_w, 0))
TARGET.parent.mkdir(parents=True, exist_ok=True)
parser = argparse.ArgumentParser()
parser.add_argument("--check", action="store_true", help="compare prepared source pixels with the committed runtime atlas")
parser.add_argument("--output", type=Path, help="write a generated atlas to a separate path")
args = parser.parse_args()
if args.check:
    with Image.open(TARGET) as committed:
        actual = committed.convert("RGBA")
    if actual.size != atlas.size or ImageChops.difference(actual, atlas).getbbox() is not None:
        raise SystemExit("committed banner atlas differs from the prepared source")
    print(f"PASS {TARGET.relative_to(ROOT)} matches source ({atlas.width}x{atlas.height})")
else:
    destination = args.output or TARGET
    destination.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(destination, "WEBP", lossless=True, method=6)
    print(f"wrote {destination} {atlas.width}x{atlas.height}")
