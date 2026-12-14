"""Join the tour screenshots (node tour.mjs) into docs/images/tour.gif with captions.

Usage: python tour.py <frames-dir>
"""

import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

CAPTIONS = [
    "1 · Start with a profile",
    "2 · A profile: Home",
    "3 · A group: the devices of a room",
    "4 · A schedule: drag the slot, pick the days",
    "5 · What it does: mode, temperature, fan",
    "6 · The week at a glance",
    "7 · Or one row per day",
    "8 · Serpentine card: the whole house",
    "9 · Ring card: the week as a ring",
]
WIDTH, BAR, TEAL = 640, 46, (0, 137, 123)


def font(size: int) -> ImageFont.ImageFont:
    for name in ("arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


# Mouse pointer (tip at 0, 0) and the ring of a click.
ARROW = [(0, 0), (0, 19), (5, 14), (8.5, 22), (12, 20.5), (8.5, 13), (15, 13)]


def pointer(image: Image.Image, at: tuple[float, float], click: bool) -> None:
    layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    x, y = at
    if click:
        draw.ellipse((x - 20, y - 20, x + 20, y + 20), fill=(0, 137, 123, 70), outline=(0, 137, 123, 230), width=3)
    shape = [(x + px * 1.2, y + py * 1.2) for px, py in ARROW]
    draw.polygon(shape, fill=(20, 24, 28, 255), outline=(255, 255, 255, 255), width=2)
    image.alpha_composite(layer)


def frames(path: Path, caption: str) -> list[tuple[Image.Image, int]]:
    """The scene, then the pointer moving to its target, then the click."""
    shot = Image.open(path).convert("RGBA")
    scale = WIDTH / shot.width
    shot = shot.resize((WIDTH, round(shot.height * scale)), Image.LANCZOS)
    base = Image.new("RGBA", (WIDTH, BAR + shot.height), TEAL + (255,))
    base.alpha_composite(shot, (0, BAR))
    ImageDraw.Draw(base).text((16, BAR // 2), caption, fill="white", font=font(20), anchor="lm")
    box = json.loads(path.with_suffix(".json").read_text()) if path.with_suffix(".json").exists() else None
    if not box:
        return [(base, 2600)]
    target = ((box["x"] + box["w"] / 2) * scale, BAR + (box["y"] + box["h"] / 2) * scale)
    start = (target[0] + 90, target[1] + 70)
    steps = []
    for i, (part, ms) in enumerate([(0.0, 900), (0.5, 120), (1.0, 500)]):
        image = base.copy()
        pointer(image, (start[0] + (target[0] - start[0]) * part, start[1] + (target[1] - start[1]) * part), False)
        steps.append((image, ms))
    image = base.copy()
    pointer(image, target, True)
    steps.append((image, 900))
    return steps


shots = sorted(Path(sys.argv[1]).glob("*.png"))
sequence = [step for path, caption in zip(shots, CAPTIONS, strict=True) for step in frames(path, caption)]
images = [
    image.convert("RGB").quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
    for image, _ in sequence
]
durations = [ms for _, ms in sequence]
durations[-1] = 3500
out = Path(__file__).parents[1] / "docs" / "images" / "tour.gif"
images[0].save(out, save_all=True, append_images=images[1:], duration=durations, loop=0, optimize=True)
print(out, out.stat().st_size // 1024, "kB")
