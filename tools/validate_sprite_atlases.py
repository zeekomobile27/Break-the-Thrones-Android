#!/usr/bin/env python3
"""Statically validate authored four-frame WebP atlas rows used by the scene renderer."""
from pathlib import Path
from PIL import Image, ImageChops
import sys

ROOT = Path(__file__).resolve().parents[1]
ATLASES = [
    (ROOT / "app/src/main/assets/scene/worker/smith_frames.webp", 1),
    (ROOT / "app/src/main/assets/scene/farm/farmer_frames.webp", 1),
    (ROOT / "app/src/main/assets/scene/flags/royal_banner_frames.webp", 1),
    (ROOT / "app/src/main/assets/scene/units/guard_directions_atlas.webp", 4),
    (ROOT / "app/src/main/assets/scene/miner/miner_frames.webp", 1),
    (ROOT / "app/src/main/assets/scene/healer/healer_frames.webp", 1),
]
FRAME_COUNT = 4
ALPHA_THRESHOLD = 32
MIN_OCCUPANCY = 0.04
EDGE_GUARD = 2
BASELINE_TOLERANCE = 0.035
errors = []

for path, rows in ATLASES:
    try:
        with Image.open(path) as encoded:
            if encoded.format != "WEBP":
                errors.append(f"{path.name}: expected WebP, got {encoded.format}")
            atlas = encoded.convert("RGBA")
    except Exception as exc:
        errors.append(f"{path}: cannot decode ({exc})")
        continue

    width, height = atlas.size
    if width % FRAME_COUNT or height % rows:
        errors.append(
            f"{path.name}: dimensions {width}x{height} not divisible by {FRAME_COUNT} columns × {rows} rows"
        )
        continue
    fw, fh = width // FRAME_COUNT, height // rows

    for row in range(rows):
        bboxes, frames = [], []
        y0 = row * fh
        for col in range(FRAME_COUNT):
            x0 = col * fw
            frame = atlas.crop((x0, y0, x0 + fw, y0 + fh))
            alpha = frame.getchannel("A")
            mask = alpha.point(lambda value: 255 if value > ALPHA_THRESHOLD else 0)
            bbox = mask.getbbox()
            histogram = alpha.histogram()
            occupancy = sum(histogram[ALPHA_THRESHOLD + 1:]) / (fw * fh)
            if bbox is None or occupancy < MIN_OCCUPANCY:
                errors.append(f"{path.name}[row={row},frame={col}]: empty/near-empty frame ({occupancy:.3f})")
                continue
            bx0, by0, bx1, by1 = bbox
            if min(bx0, by0, fw - bx1, fh - by1) < EDGE_GUARD:
                errors.append(f"{path.name}[row={row},frame={col}]: opaque subject touches crop edge: {bbox}")
            band_max = 0
            if col > 0:
                band_max = max(band_max, atlas.crop((x0, y0, x0 + EDGE_GUARD, y0 + fh)).getchannel("A").getextrema()[1])
            if col < FRAME_COUNT - 1:
                band_max = max(band_max, atlas.crop((x0 + fw - EDGE_GUARD, y0, x0 + fw, y0 + fh)).getchannel("A").getextrema()[1])
            if band_max > ALPHA_THRESHOLD:
                errors.append(f"{path.name}[row={row},frame={col}]: visible alpha in inter-frame guard band")
            bboxes.append(bbox)
            frames.append(frame)
            print(f"PASS {path.relative_to(ROOT)} row={row} frame={col} size={fw}x{fh} coverage={occupancy:.3f} bbox={bbox}")

        if len(bboxes) != FRAME_COUNT:
            continue
        bottoms = [box[3] for box in bboxes]
        if max(bottoms) - min(bottoms) > fh * BASELINE_TOLERANCE:
            errors.append(
                f"{path.name}[row={row}]: anchor/baseline drift {max(bottoms)-min(bottoms)}px exceeds {fh*BASELINE_TOLERANCE:.1f}px"
            )
        for col in range(FRAME_COUNT):
            nxt = (col + 1) % FRAME_COUNT
            diff = ImageChops.difference(frames[col], frames[nxt]).convert("RGB")
            max_channel = ImageChops.lighter(ImageChops.lighter(diff.getchannel("R"), diff.getchannel("G")), diff.getchannel("B"))
            changed = sum(max_channel.histogram()[13:])
            if changed < fw * fh * 0.002:
                errors.append(f"{path.name}[row={row}]: frames {col} and {nxt} are duplicates/static ({changed} changed pixels)")

if errors:
    print("\nSPRITE ATLAS VALIDATION FAILED", file=sys.stderr)
    for error in errors:
        print(f"ERROR {error}", file=sys.stderr)
    raise SystemExit(1)
print(f"\nSPRITE ATLAS VALIDATION PASSED: {len(ATLASES)} atlases; all authored rows and frames checked")
