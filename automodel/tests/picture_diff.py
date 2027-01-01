"""Rank paired PNG captures by whole-image and worst 16-pixel tile error."""
import json
from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageStat


def starts(size):
    # Anchor a full last tile at the edge even for heights like 360.
    return [*range(0, size - 16, 16), max(0, size - 16)]


def compare(left, right):
    with Image.open(left) as a, Image.open(right) as b:
        if a.size != b.size:
            raise ValueError(f"{left.name}: different image sizes {a.size} and {b.size}")
        diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
    mean = sum(ImageStat.Stat(diff).mean) * 100 / (255 * 3)
    width, height = min(16, diff.width), min(16, diff.height)
    worst = -1
    for y in starts(diff.height):
        for x in starts(diff.width):
            total = sum(diff.crop((x, y, x + width, y + height)).tobytes())
            if total > worst:
                worst, origin = total, (x, y)
    tile = worst * 100 / (255 * 3 * width * height)
    return dict(image=left.name, mean=mean, tile=tile, x=origin[0], y=origin[1])


def rank(left, right):
    names = {p.name for p in left.glob("*.png")}
    missing = names.symmetric_difference(p.name for p in right.glob("*.png"))
    if not names or missing:
        raise ValueError(f"Expected paired PNGs. Unpaired files: {sorted(missing)[:5]}")
    rows = [compare(left / name, right / name) for name in sorted(names)]
    return {key: sorted(rows, key=lambda row: row[field], reverse=True)
            for key, field in [("byMean", "mean"), ("byTile", "tile")]}


if __name__ == "__main__":
    json.dump(rank(*map(Path, sys.argv[1:])), sys.stdout, indent=2)
    print()
