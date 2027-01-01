"""Time a dense cover and stop a second run while the GPU is busy."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from time import monotonic, sleep
from uuid import uuid4

from PIL import Image

exe = Path(sys.argv[1]).resolve()


def cli(*args):
    reply = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=15)
    assert reply.returncode == 0, (args, reply.stdout[:300], reply.stderr[:300])
    return json.loads(reply.stdout)


def start_cover():
    job = cli("pack", "pictures", "--to", dest, "--no-wait")["job"]
    start = monotonic()
    while True:
        state = cli("job", "show", job)
        assert state["state"] in ("queued", "running") and monotonic() - start < 10, state
        if state.get("progress") == "Cover":
            return job
        sleep(.01)


def stop(job):
    start = monotonic()
    assert cli("job", "cancel", job)["state"] == "cancelled"
    while list(parent.glob(".pictures-*")):
        assert monotonic() - start < 5, "The worker kept drawing after Stop"
        sleep(.01)
    assert not dest.exists()
    print(f"Stop to cleanup: {(monotonic()-start)*1000:.0f} ms")


with tempfile.TemporaryDirectory() as tmp:
    parent = Path(tmp)
    dest = parent / "Page"
    root = parent / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(root), AUTOMODEL_PACK="Town")
    book = root / "packs" / cli("pack", "create", "Town", "--standalone")["id"] / "pack.json"
    cli("model", "import", "--sample", "cart", "--sample", "lantern", "--standalone")
    cli("scene", "arrange", "--add", '[{"model":"Market cart"},{"model":"Street lantern"}]', "--standalone")
    p = json.loads(book.read_bytes())
    scene = p["scenes"][0]
    scene["objects"] = [
        dict(scene["objects"][(x + z) % 2], id=str(uuid4()), position=[(x - 18.5)*2, 0, (z - 17.5)*2])
        for z in range(36) for x in range(38)
    ]
    scene["camera"].update(position=[38, 40, 38], target=[0, 0, 0])
    book.write_text(json.dumps(p))
    job = start_cover()
    start = monotonic()
    try:
        while not cli("job", "show", job).get("done"):
            assert monotonic() - start < 25, "Cover took too long"
            sleep(.02)
        elapsed = monotonic() - start
        print(f"1,368 objects, cover in {elapsed:.2f} s")
        with Image.open(next(parent.glob(".pictures-*/cover.png"))) as image:
            assert image.size == (630, 500)
            lo, hi = image.convert("L").getextrema()
            assert hi - lo > 30
    finally:
        stop(job)
    job = start_cover()
    try:
        sleep(elapsed / 2)
        start = monotonic()
        assert cli("status")["running"]
        print(f"Status during render: {(monotonic()-start)*1000:.0f} ms")
    finally:
        stop(job)
    for _ in range(250):
        if not (root / "engine.json").exists():
            break
        sleep(.02)
    assert not (root / "engine.json").exists()
