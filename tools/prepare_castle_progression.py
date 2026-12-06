"""Normalize refined castle art into fixed-anchor, transparent runtime sprites.

The source renders were produced by transforming the Blender tier-1 reference
and iterating the same orthographic composition for tiers 2-4. The artwork stays
in the source tree; this tool creates the 512 px master sprites and lossless
WebP Android resources without stretching their aspect ratio.
"""
from pathlib import Path
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "art/source/phase1/generated/castle_progression/raw"
MASTER = ROOT / "art/source/phase1/generated/castle_progression/refined"
RUNTIME = ROOT / "app/src/main/res/drawable-nodpi"
CONTACT = ROOT / "art/source/phase1/blender/castle_progression_runtime_preview.png"
CANVAS = 512
CONTENT_WIDTH = 384
GROUND_Y = 507


def clean_and_fit(src: Path) -> Image.Image:
    image = Image.open(src).convert("RGBA")
    alpha = image.getchannel("A")
    # Threshold generated low-alpha fringe, then erode one 2 px ring so colored
    # edge contamination does not survive the downsample. The final feather is
    # applied after resizing to restore a clean antialiased cutout.
    mask = alpha.point(lambda value: 255 if value >= 24 else 0).filter(ImageFilter.MinFilter(5))
    if mask.getbbox() is None:
        raise ValueError(f"No opaque castle pixels in {src}")
    bounds = mask.getbbox()
    if bounds is None:
        raise ValueError(f"Mask vanished during cleanup: {src}")
    image = image.crop(bounds)
    mask = mask.crop(bounds)
    image.putalpha(mask)
    scale = CONTENT_WIDTH / image.width
    new_size = (CONTENT_WIDTH, max(1, round(image.height * scale)))
    image = image.resize(new_size, Image.Resampling.LANCZOS)
    mask = mask.resize(new_size, Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(0.45))
    image.putalpha(mask)
    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    x = (CANVAS - new_size[0]) // 2
    y = GROUND_Y - new_size[1]
    if y < 12:
        raise ValueError(f"Tier exceeds sprite frame: {src} -> {new_size}")
    canvas.alpha_composite(image, (x, y))
    return canvas


def main() -> None:
    MASTER.mkdir(parents=True, exist_ok=True)
    RUNTIME.mkdir(parents=True, exist_ok=True)
    preview = Image.new("RGBA", (1024, 640), (66, 55, 43, 255))
    for tier in range(1, 5):
        source = RAW / f"castle_base_level_{tier}_ai-source.png"
        sprite = clean_and_fit(source)
        name = f"city_castle_base_tier_{tier}"
        sprite.save(MASTER / f"{name}.png", optimize=True)
        sprite.save(RUNTIME / f"{name}.webp", "WEBP", lossless=True, method=6)
        preview.alpha_composite(sprite.resize((256, 256), Image.Resampling.LANCZOS), (tier * 256 - 256, 45))
    # Preview is a composite of processed project sprites, not an in-game capture.
    from PIL import ImageDraw
    draw = ImageDraw.Draw(preview)
    for tier in range(1, 5):
        draw.text(((tier - 1) * 256 + 98, 12), f"TIER {tier}", fill=(237, 214, 172))
    preview.convert("RGB").save(CONTACT, optimize=True)


if __name__ == "__main__":
    main()
