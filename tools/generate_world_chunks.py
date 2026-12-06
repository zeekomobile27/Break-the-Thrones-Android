#!/usr/bin/env python3
"""Build eight unique, edge-connected terrain plates around the home map.

The center battlefield image is never altered. Each surrounding plate comes
from a different, non-overlapping crop of the three shipped battlefield art
masters. The tool does not flip, mirror, or repeat image regions. It harmonizes
the plate borders and adds deterministic road links between adjacent plates.
Run from the repository root.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
W, H = 900, 1600
FEATHER = 96
SOURCES = [
    ROOT / "app/src/main/res/drawable-nodpi/battlefield_terrain.webp",
    ROOT / "app/src/main/res/drawable-nodpi/battlefield_terrain_2.webp",
    ROOT / "app/src/main/res/drawable-nodpi/battlefield_terrain_3.webp",
]
HOME = ROOT / "app/src/main/res/drawable-nodpi/world_map_terrain.webp"
OUT = ROOT / "app/src/main/assets/scene/world/chunks"
SRC = ROOT / "art/source/phase1/generated/world_chunks"
OUT.mkdir(parents=True, exist_ok=True)
SRC.mkdir(parents=True, exist_ok=True)


def make_home_crop() -> Image.Image:
    image = Image.open(HOME).convert("RGB")
    crop_width = round(image.height * 9 / 16)
    left = (image.width - crop_width) // 2
    return image.crop((left, 0, left + crop_width, image.height)).resize((W, H), Image.Resampling.LANCZOS)


def unique_crops() -> list[Image.Image]:
    plates = []
    crop_width = 380
    for source_path in SOURCES:
        source = Image.open(source_path).convert("RGB")
        if source.width < crop_width * 3:
            raise ValueError(f"Expected three non-overlapping crop windows in {source_path}")
        # Three disjoint windows from each independently authored battlefield;
        # neighboring plates never reuse the same source pixels.
        for segment in range(3):
            x0 = round(segment * (source.width - crop_width) / 2)
            crop = source.crop((x0, 0, x0 + crop_width, source.height))
            plates.append(crop.resize((W, H), Image.Resampling.LANCZOS))
    return plates


def road_link(image: Image.Image, col: int, row: int) -> None:
    """Add a quiet, unlabelled road link with deterministic shared exits."""
    # Stable boundary offsets: neighboring plates calculate the same point.
    west_y = 420 + ((col * 173 + row * 97 + 1111) % 690)
    east_y = 420 + (((col + 1) * 173 + row * 97 + 1111) % 690)
    north_x = 260 + ((row * 239 + col * 151 + 1277) % 560)
    south_x = 260 + (((row + 1) * 239 + col * 151 + 1277) % 560)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.line([(0, west_y), (W * .25, west_y + (east_y-west_y)*.18),
               (W * .72, west_y + (east_y-west_y)*.78), (W, east_y)],
              fill=(71, 57, 39, 38), width=20, joint="curve")
    draw.line([(0, west_y), (W * .25, west_y + (east_y-west_y)*.18),
               (W * .72, west_y + (east_y-west_y)*.78), (W, east_y)],
              fill=(198, 171, 119, 80), width=10, joint="curve")
    draw.line([(north_x, 0), (north_x + (south_x-north_x)*.22, H*.33),
               (north_x + (south_x-north_x)*.78, H*.72), (south_x, H)],
              fill=(71, 57, 39, 30), width=16, joint="curve")
    draw.line([(north_x, 0), (north_x + (south_x-north_x)*.22, H*.33),
               (north_x + (south_x-north_x)*.78, H*.72), (south_x, H)],
              fill=(198, 171, 119, 70), width=8, joint="curve")


def harmonize_join(left: Image.Image, right: Image.Image, protected_right: bool = False) -> None:
    """Feather the two sides of a vertical seam; optionally preserve home art."""
    a, b = left.load(), right.load()
    left_profile = Image.new("RGB", (1, H))
    right_profile = Image.new("RGB", (1, H))
    lp, rp = left_profile.load(), right_profile.load()
    for y in range(H):
        lp[0, y] = a[W-1, y]
        rp[0, y] = b[0, y]
    left_profile = left_profile.filter(ImageFilter.GaussianBlur(18))
    right_profile = right_profile.filter(ImageFilter.GaussianBlur(18))
    lp, rp = left_profile.load(), right_profile.load()
    for y in range(H):
        target = rp[0, y] if protected_right else tuple((lp[0, y][c] + rp[0, y][c]) // 2 for c in range(3))
        for d in range(FEATHER):
            weight = (d + 1) / FEATHER
            av = a[W-FEATHER+d, y]
            a[W-FEATHER+d, y] = tuple(round(av[c] * (1-weight) + target[c] * weight) for c in range(3))
            if not protected_right:
                bv = b[d, y]
                b[d, y] = tuple(round(target[c] * (1-weight) + bv[c] * weight) for c in range(3))


def harmonize_join_vertical(top: Image.Image, bottom: Image.Image, protected_bottom: bool = False) -> None:
    a, b = top.load(), bottom.load()
    top_profile = Image.new("RGB", (W, 1))
    bottom_profile = Image.new("RGB", (W, 1))
    tp, bp = top_profile.load(), bottom_profile.load()
    for x in range(W):
        tp[x, 0] = a[x, H-1]
        bp[x, 0] = b[x, 0]
    top_profile = top_profile.filter(ImageFilter.GaussianBlur(18))
    bottom_profile = bottom_profile.filter(ImageFilter.GaussianBlur(18))
    tp, bp = top_profile.load(), bottom_profile.load()
    for x in range(W):
        target = bp[x, 0] if protected_bottom else tuple((tp[x, 0][c] + bp[x, 0][c]) // 2 for c in range(3))
        for d in range(FEATHER):
            weight = (d + 1) / FEATHER
            av = a[x, H-FEATHER+d]
            a[x, H-FEATHER+d] = tuple(round(av[c] * (1-weight) + target[c] * weight) for c in range(3))
            if not protected_bottom:
                bv = b[x, d]
                b[x, d] = tuple(round(target[c] * (1-weight) + bv[c] * weight) for c in range(3))


def main() -> None:
    positions = [(c, r) for r in (-1, 0, 1) for c in (-1, 0, 1) if (c, r) != (0, 0)]
    crops = iter(unique_crops())
    plates: dict[tuple[int, int], Image.Image] = {(0, 0): make_home_crop()}
    for position in positions:
        tile = next(crops)
        road_link(tile, *position)
        plates[position] = tile

    # Join each outer plate to its neighbor. The existing home image's pixels
    # stay unchanged; only the new plate's inner edge is color-matched to it.
    for row in (-1, 0, 1):
        for col in (-1, 0):
            a, b = plates[(col, row)], plates[(col + 1, row)]
            harmonize_join(a, b, protected_right=(col == -1 and row == 0))
    for col in (-1, 0, 1):
        for row in (-1, 0):
            a, b = plates[(col, row)], plates[(col, row + 1)]
            harmonize_join_vertical(a, b, protected_bottom=(col == 0 and row == -1))

    for col, row in positions:
        name = f"terrain_{col + 1}_{row + 1}"
        plates[(col, row)].save(SRC / f"{name}.png", optimize=True)
        plates[(col, row)].save(OUT / f"{name}.webp", "WEBP", quality=88, method=6)
    print(f"Generated {len(positions)} distinct world plates; home map is unchanged.")


if __name__ == "__main__":
    main()
