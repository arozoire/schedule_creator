"""Join the tour screenshots (node tour.mjs) into docs/images/tour.gif with captions.

Usage: python tour.py <frames-dir>
"""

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


def frame(path: Path, caption: str) -> Image.Image:
    shot = Image.open(path).convert("RGB")
    shot = shot.resize((WIDTH, round(shot.height * WIDTH / shot.width)), Image.LANCZOS)
    image = Image.new("RGB", (WIDTH, BAR + shot.height), TEAL)
    image.paste(shot, (0, BAR))
    draw = ImageDraw.Draw(image)
    draw.text((16, BAR // 2), caption, fill="white", font=font(20), anchor="lm")
    return image.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


frames = sorted(Path(sys.argv[1]).glob("*.png"))
images = [frame(path, caption) for path, caption in zip(frames, CAPTIONS, strict=True)]
out = Path(__file__).parents[1] / "docs" / "images" / "tour.gif"
images[0].save(
    out,
    save_all=True,
    append_images=images[1:],
    duration=[2300] * (len(images) - 1) + [3500],
    loop=0,
    optimize=True,
)
print(out, out.stat().st_size // 1024, "kB")
