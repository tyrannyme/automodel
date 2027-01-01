"""Check every converted review against its original bytes."""
import hashlib
import json
from pathlib import Path
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zlib


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png(seed, size):
    rng = random.Random(seed)
    head = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    pixels = bytearray(rng.randbytes(size * size * 4))
    if seed % 2 == 0:
        pixels[3::4] = b"\xff" * (size * size)
    rows = b"".join(b"\0" + pixels[i:i + size * 4] for i in range(0, len(pixels), size * 4))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) +
            chunk(b"IDAT", zlib.compress(rows, 1)) + chunk(b"IEND", b""))


def convert(exe, target, broken=False):
    start = time.perf_counter()
    result = subprocess.run([exe, "library", "convert", old, "--to", target, "--progress"],
                            capture_output=True, timeout=120)
    elapsed = time.perf_counter() - start
    assert result.returncode == (8 if broken else 0), (result.stdout, result.stderr)
    report = json.loads(result.stdout)
    assert len(report["failed"]) == int(broken), report
    assert len(result.stderr.splitlines()) == 3, result.stderr
    return elapsed


def digests(target):
    return {p.name: hashlib.sha256(p.read_bytes()).digest()
            for p in (target / "packs" / pack / "reviews").rglob("*.png")}


exe = Path(sys.argv[1]).resolve()
benchmark = "--bench" in sys.argv
count, size = (64, 512) if benchmark else (37, 120)
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    old = root / "old"
    shutil.copytree(Path(__file__).resolve().parents[2] / "fixtures/format/packs-data", old)
    sample = next(old.glob("packs/*/reviews/*/*-ready-review.png"))
    pack = sample.parents[2].name
    prefix = sample.name[:36]
    images = [png(i, size) for i in range(4)]
    expected = [hashlib.sha256(data).digest() for data in images]
    sample.unlink()
    want = {}
    for i in range(count):
        label = "ready" if i % 2 else "blockout"
        path = sample.with_name(f"{prefix}-{label}-{i}.png")
        path.write_bytes(images[i % 4])
        want[path.stem[37:] + ".png"] = expected[i % 4]
    for i in range(3 if benchmark else 1):
        target = root / f"batch-{i}"
        elapsed = convert(exe, target)
        assert digests(target) == want
        print(f"{exe.name} converted {count} pictures at {size}x{size} in {elapsed:.3f}s")
    # Two files mapping to the same name must agree, even on a cloning volume.
    duplicate = sample.parent.with_name("11111111-1111-4111-8111-111111111111") / path.name
    duplicate.parent.mkdir()
    duplicate.write_bytes(images[1])
    convert(exe, root / "broken", broken=True)
    assert not (root / "broken/packs" / pack).exists()
    assert path.read_bytes() == images[(count - 1) % 4]
    print("All review bytes match. A conflicting copy leaves no incomplete pack.")
