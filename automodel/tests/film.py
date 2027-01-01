"""Measure one four-second orbit, including startup, drawing and encoding."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()


def cli(*args):
    reply = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=120)
    assert reply.returncode == 0, reply.stdout[:500]
    return json.loads(reply.stdout)


with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(AUTOMODEL_LIBRARY=str(Path(tmp) / "library"), AUTOMODEL_PACK="Town")
    cli("pack", "create", "Town")
    cli("model", "import", "--sample", "lantern")
    cli("scene", "arrange", "--add", json.dumps([dict(model="Street lantern")]))
    shot = dict(position=[2, 2, 3], target=[0, .8, 0], width=1280, height=720,
                film=dict(seconds=4, fps=30, orbit=360, loop=True))
    cli("scene", "shot", "Turn", "--input", json.dumps(shot))
    start = time.perf_counter()
    film = cli("scene", "capture", "--shot", "Turn", "--format", "webm")
    elapsed = time.perf_counter() - start
    assert film["frames"] == 120 and len(film["images"]) == 1
    assert film["seam"]["changed"] < .01, film["seam"]
    probe = subprocess.check_output(["ffprobe", "-v", "error", "-count_frames", "-show_entries",
                                     "stream=nb_read_frames,width,height", "-of", "json", film["file"]])
    assert json.loads(probe)["streams"][0] == dict(width=1280, height=720, nb_read_frames="120")
    print(f'120 frames, 1280 × 720, WebM in {elapsed:.3f} s, seam {film["seam"]["changed"]:.5f}')

    # The reply carries eight quick views, even when tracing the movie.
    shot.update(width=96, height=64, film=dict(seconds=.3, fps=10, orbit=360, loop=True))
    preview = cli("scene", "shot", "Short", "--input", json.dumps(shot))
    sheet = Path(preview["images"][0]).read_bytes()
    assert struct.unpack(">II", sheet[16:24]) == (384, 128)
    frames = []
    for flags in ((), ("--traced",)):
        start = time.perf_counter()
        movie = cli("scene", "capture", "--shot", "Short", "--format", "webm", *flags)
        print(f'3 frames, 96 × 64, {"traced" if flags else "quick"} in {time.perf_counter() - start:.3f} s')
        assert movie["seam"] == preview["film"]["seam"]
        assert Path(movie["images"][0]).read_bytes() == sheet
        pixels = subprocess.check_output(["ffmpeg", "-v", "error", "-i", movie["file"],
                                          "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"])
        assert len(pixels) == 3 * 96 * 64 * 3
        frames.append(pixels)
    assert frames[0] != frames[1], "Tracing did not change the decoded movie"
