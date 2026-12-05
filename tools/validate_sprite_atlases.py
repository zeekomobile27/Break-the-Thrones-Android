#!/usr/bin/env python3
"""Validate runtime 4-column sprite atlases: dimensions, alpha, edge bleed and motion."""
from pathlib import Path
from PIL import Image, ImageChops
import sys

ROOT = Path(__file__).resolve().parents[1]
ATLASES = [
    ROOT / "app/src/main/assets/scene/worker/smith_frames.webp",
    ROOT / "app/src/main/assets/scene/farm/farmer_frames.webp",
    ROOT / "app/src/main/assets/scene/flags/royal_banner_frames.webp",
    ROOT / "app/src/main/assets/scene/guards/guard_patrol_frames.webp",
    ROOT / "app/src/main/assets/scene/miner/miner_frames.webp",
    ROOT / "app/src/main/assets/scene/healer/healer_frames.webp",
]
FRAME_COUNT = 4
ALPHA_THRESHOLD = 32
MIN_OCCUPANCY = 0.04
EDGE_GUARD = 2
BASELINE_TOLERANCE = 0.035
errors = []

for path in ATLASES:
    try:
        with Image.open(path) as encoded:
            if encoded.format != "WEBP":
                errors.append(f"{path.name}: expected WebP, got {encoded.format}")
            atlas = encoded.convert("RGBA")
    except Exception as exc:
        errors.append(f"{path}: cannot decode ({exc})")
        continue
    width, height = atlas.size
    if width % FRAME_COUNT:
        errors.append(f"{path.name}: width {width} not divisible by {FRAME_COUNT}")
        continue
    fw = width // FRAME_COUNT
    bboxes, frames = [], []
    for i in range(FRAME_COUNT):
        frame = atlas.crop((i * fw, 0, (i + 1) * fw, height))
        alpha = frame.getchannel("A")
        mask = alpha.point(lambda value: 255 if value > ALPHA_THRESHOLD else 0)
        bbox = mask.getbbox()
        histogram = alpha.histogram()
        occupancy = sum(histogram[ALPHA_THRESHOLD + 1:]) / (fw * height)
        if bbox is None or occupancy < MIN_OCCUPANCY:
            errors.append(f"{path.name}[{i}]: empty/near-empty frame (coverage {occupancy:.3f})")
            continue
        x0, y0, x1, y1 = bbox
        if min(x0, y0, fw - x1, height - y1) < EDGE_GUARD:
            errors.append(f"{path.name}[{i}]: opaque subject touches crop edge: {bbox}")
        # Guard bands ensure an adjacent frame cannot bleed into this crop.
        band_max = 0
        if i > 0:
            band_max = max(band_max, atlas.crop((i * fw, 0, i * fw + EDGE_GUARD, height)).getchannel("A").getextrema()[1])
        if i < FRAME_COUNT - 1:
            band_max = max(band_max, atlas.crop(((i + 1) * fw - EDGE_GUARD, 0, (i + 1) * fw, height)).getchannel("A").getextrema()[1])
        if band_max > ALPHA_THRESHOLD:
            errors.append(f"{path.name}[{i}]: visible alpha in inter-frame guard band")
        bboxes.append(bbox)
        frames.append(frame)
        print(f"PASS {path.relative_to(ROOT)} frame={i} size={fw}x{height} coverage={occupancy:.3f} bbox={bbox}")
    if len(bboxes) != FRAME_COUNT:
        continue
    bottoms = [box[3] for box in bboxes]
    if max(bottoms) - min(bottoms) > height * BASELINE_TOLERANCE:
        errors.append(f"{path.name}: anchor/baseline drift {max(bottoms)-min(bottoms)}px exceeds {height*BASELINE_TOLERANCE:.1f}px")
    for i in range(FRAME_COUNT):
        nxt = (i + 1) % FRAME_COUNT
        diff = ImageChops.difference(frames[i], frames[nxt]).convert("RGB")
        max_channel = ImageChops.lighter(ImageChops.lighter(diff.getchannel("R"), diff.getchannel("G")), diff.getchannel("B"))
        changed = sum(max_channel.histogram()[13:])
        if changed < fw * height * 0.002:
            errors.append(f"{path.name}: frames {i} and {nxt} are duplicates/static ({changed} changed pixels)")

if errors:
    print("\nSPRITE ATLAS VALIDATION FAILED", file=sys.stderr)
    for error in errors:
        print(f"ERROR {error}", file=sys.stderr)
    raise SystemExit(1)
print(f"\nSPRITE ATLAS VALIDATION PASSED: {len(ATLASES)} atlases × {FRAME_COUNT} frames")
