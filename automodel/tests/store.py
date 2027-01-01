"""Validate publication, timing and cancellation with a private store folder."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from PIL import Image, ImageChops

exe = Path(sys.argv[1]).resolve()


def call(*args, error=None):
    result = subprocess.run([exe, *args], capture_output=True, timeout=90)
    assert result.stdout, (args, result.stderr)
    data = json.loads(result.stdout)
    assert data.get("error", {}).get("code") == error, (args, data)
    return data


with tempfile.TemporaryDirectory() as tmp:
    parent = Path(tmp)
    root = parent / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(root), AUTOMODEL_PACK="Store")
    call("pack", "create", "Store")
    call("model", "import", "--sample", "cart", "--sample", "lantern", "--folder", "Town")
    # no scene, an empty one, and one whose only object is hidden
    call("pack", "pictures", "--to", parent / "None", error="not_found")
    call("scene", "create", "Playground")
    call("pack", "pictures", "--to", parent / "None", error="bad_input")
    call("scene", "arrange", "--add", '[{"model":"Market cart","hidden":true}]')
    call("pack", "pictures", "--to", parent / "None", error="bad_input")
    assert not (parent / "None").exists()
    call("scene", "arrange", "--clear", "--add", '[{"model":"Market cart"},{"model":"Street lantern","position":[1.5,0,0]}]')
    dest = parent / "Page"
    result = call("pack", "pictures", "--to", dest)
    assert Path(result["folder"]) == dest
    old = {p: p.read_bytes() for p in dest.rglob("*") if p.is_file()}
    assert sum(map(len, old.values())) == result["bytes"]
    with Image.open(result["spin"]) as gif:
        assert gif.size == (630, 500) and gif.n_frames == 36 and gif.info["loop"] == 0
        elapsed = 0
        first = gif.convert("RGB")
        for i in range(gif.n_frames):
            gif.seek(i)
            elapsed += gif.info["duration"]
            if i == 9:
                assert ImageChops.difference(first, gif.convert("RGB")).getbbox()
        assert elapsed == 4000, elapsed
    assert (dest / "spin.gif").stat().st_size <= 3000000
    extra = dest / "pieces" / "Town" / "notes.txt"
    extra.write_text("keep")
    call("pack", "pictures", "--to", dest, "--overwrite", error="conflict")
    assert extra.read_text() == "keep"
    extra.unlink()
    job = call("pack", "pictures", "--to", dest, "--overwrite", "--no-wait")["job"]
    start = time.monotonic()
    while True:
        reply = call("job", "show", job)
        assert time.monotonic() - start < 30, reply
        if reply.get("done", 0) >= 1:
            break
        time.sleep(.02)
    assert reply["total"] == 5 and reply["progress"]
    assert call("job", "cancel", job)["state"] == "cancelled"
    call("job", "wait", job, error="cancelled")
    call("pack", "list")
    assert not list(parent.glob(".pictures-*"))
    assert old == {p: p.read_bytes() for p in dest.rglob("*") if p.is_file()}
    # A hard stop while rendering a replacement leaves the last complete set.
    process = subprocess.Popen([exe, "pack", "pictures", "--to", dest, "--overwrite", "--standalone"],
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        start = time.monotonic()
        while not list(parent.glob(".pictures-*/cover.png")):
            assert process.poll() is None and time.monotonic() - start < 45
            time.sleep(.01)
    finally:
        if process.poll() is None:
            process.kill()
        process.wait(timeout=10)
    assert process.returncode != 0
    assert old == {p: p.read_bytes() for p in dest.rglob("*") if p.is_file()}

    # An MCP call without an output path uses the caller's folder.
    caller = parent / "Caller"
    caller.mkdir()
    messages = [dict(method="initialize", params=dict(protocolVersion="2025-06-18")),
                dict(method="tools/call", params=dict(name="pack_pictures", arguments=dict(pack="Store")))]
    request = "".join(json.dumps(dict(jsonrpc="2.0", id=i+1, **msg)) + "\n" for i, msg in enumerate(messages))
    reply = subprocess.run([exe, "mcp", "--all-tools"], input=request, capture_output=True, cwd=caller,
                           text=True, timeout=120, check=True)
    answer = json.loads(reply.stdout.splitlines()[-1])["result"]["content"]
    assert Path(json.loads(answer[0]["text"])["folder"]) == caller / "Store_itch"
    assert [item["type"] for item in answer[1:]] == ["image", "image"]
    print("Interrupted overwrite kept the full folder. MCP returned the cover and grid.")
    print("36 frames in four seconds, progress, nested file protection and cancellation passed")
