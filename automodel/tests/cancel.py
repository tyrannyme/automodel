"""Cancel a running video after FFmpeg has opened the provisional output."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
fixtures = Path(__file__).resolve().parents[2] / "fixtures"


def call(*args, error=False):
    result = subprocess.run([exe, *args], capture_output=True, timeout=10)
    assert result.stdout, (args, result.returncode, result.stderr)
    data = json.loads(result.stdout)
    assert ("error" in data) == error, (args, data)
    return data


with tempfile.TemporaryDirectory() as temp:
    dest = Path(temp)
    root = dest / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(root), AUTOMODEL_PACK="Stage")
    call("pack", "create", "Stage")
    call("model", "import", fixtures / "skinned-worm.glb", "--name", "Actor")
    call("scene", "arrange", "--add", '[{"model":"Actor"}]')
    call("scene", "shot", "Turn", "--width", "640", "--height", "360", "--film",
         '{"seconds":15,"fps":30,"orbit":360}')
    target = dest / "turn.webm"
    target.write_bytes(b"old")
    manifest = next(root.glob("packs/*/pack.json"))
    old = manifest.read_bytes()
    job = call("scene", "capture", "--shot", "Turn", "--format", "webm",
               "--to", target, "--overwrite", "--no-wait")["job"]
    start = time.monotonic()
    while not list(root.glob("packs/*/films/.recording-*")):
        assert time.monotonic()-start < 10, call("job", "wait", job)
        time.sleep(.02)
    started = time.monotonic()
    reply = call("job", "cancel", job)
    assert reply["state"] == "cancelled", reply
    assert call("job", "wait", job, error=True)["error"]["code"] == "cancelled"
    call("pack", "list")
    assert time.monotonic()-started < 3
    assert manifest.read_bytes() == old
    assert not list(root.glob("packs/*/films/*"))
    assert target.read_bytes() == b"old"
    print("Cancelled while encoding, preserved the pack and output, removed temporary files.")

    query = call("model", "query", "Actor", "--code", "while (true) {}", "--no-wait")["job"]
    time.sleep(.3)
    started = time.monotonic()
    assert call("job", "cancel", query)["state"] == "cancelled"
    assert call("job", "wait", query, error=True)["error"]["code"] == "cancelled"
    call("pack", "list")
    assert time.monotonic()-started < 3
    print("Cancelled the running model helper.")
