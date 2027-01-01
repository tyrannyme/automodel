"""Check picture delivery after a completed job's files have changed."""
import base64
import json
import os
from pathlib import Path
import random
import struct
import subprocess
import sys
import tempfile
import zlib

exe = Path(sys.argv[1]).resolve()


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png(width, height, rows):
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    pixels = b"".join(b"\0" + row for row in rows)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(pixels)) + chunk(b"IEND", b""))


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    os.environ["AUTOMODEL_LIBRARY"] = tmp
    subprocess.check_output([exe, "pack", "list", "--standalone"], timeout=10)
    jobs = root / "work/jobs"
    jobs.mkdir(parents=True, exist_ok=True)
    job = "job-123456789012"
    files = [root / (name + ".png") for name in ["gone", "damaged", "first", "second", "sheet"]]
    files[1].write_bytes(b"not a PNG")
    noise = random.Random(17)
    big = png(1100, 1000, (noise.randbytes(3300) for _ in range(1000)))
    assert 3 * 1024**2 < len(big) < 6 * 1024**2
    files[2].write_bytes(big)
    files[3].write_bytes(big)
    # Caption and right-hand tile have contrast. Left panel varies by exactly two.
    small = png(4, 3, [bytes([a, 1, 0] * 2 + [0, 0, 0, 255, 255, 255]) for a in (8, 10, 255)])
    files[4].write_bytes(small)
    panels = [dict(x=x, y=0, width=2, height=2, view=name) for x, name in [(0, "front"), (2, "side")]]
    result = dict(images=list(map(str, files)), layout=dict(width=4, height=3, panels=panels),
                  id="Box", view="review", version=dict(number=1))
    (jobs / (job + ".json")).write_text(json.dumps(dict(id=job, state="done", finishedAt="2026-01-01", result=result)))
    value = json.loads(subprocess.check_output([exe, "job", "show", job, "--standalone"], timeout=15))
    warnings = value["imageWarnings"]
    assert value["images"] == result["images"][2:]
    assert [w["reason"] for w in warnings] == ["missing", "unreadable", "one_color"], warnings
    assert warnings[-1]["panels"] == ["front"] and "omitted" not in warnings[-1]
    request = dict(jsonrpc="2.0", id=1, method="tools/call", params=dict(name="job_show", arguments=dict(job=job)))
    line = subprocess.check_output([exe, "mcp", "--standalone"], input=(json.dumps(request) + "\n").encode(), timeout=20)
    reply = json.loads(line)["result"]["content"]
    report = json.loads(reply[0]["text"])
    assert report["images"] == value["images"]
    assert [base64.b64decode(image["data"]) for image in reply[1:]] == [big, small]
    assert [w["reason"] for w in report["imageWarnings"]] == ["missing", "unreadable", "too_large", "one_color"]
    for warning, path in zip(report["imageWarnings"], [files[0], files[1], files[3], files[4]]):
        assert warning["path"] == str(path) and "model_inspect" in warning["next"]
        assert warning.get("omitted", False) == (path != files[4])
    print("Missing, damaged and over-budget pictures, a blank panel and a smaller attachment passed")

# A missing sheet holds only that item. A person can still judge the actual model.
with tempfile.TemporaryDirectory() as tmp:
    os.environ.update(AUTOMODEL_LIBRARY=tmp, AUTOMODEL_PACK="Workshop")

    def call(*args, exit_code=0):
        result = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=45)
        assert result.returncode == exit_code, (args, result.returncode, result.stdout[:500], result.stderr[:300])
        return json.loads(result.stdout)

    call("pack", "create", "Workshop")
    names = ["Crate", "Post"]
    call("model", "plan", "--models", json.dumps([dict(name=n) for n in names]))
    script = 'import { box } from "flesh"; export default { Body: box(0.5, 0.5, 0.5).stand() };'
    call("model", "build", "--models", json.dumps([dict(model=n, code=script) for n in names]))
    review = call("review", "start", *names)
    Path(review["images"][0]).unlink()
    votes = [dict(item=n, verdict="ready") for n in names]
    answer = call("review", "submit", review["id"], "--verdicts", json.dumps(votes), exit_code=8)
    assert [v["verdict"] for v in answer["items"]] == ["unavailable", "ready"], answer
    assert answer["waiting"] == 1
    assert call("review", "list")["items"][0]["items"] == ["Crate"]
    assert call("review", "approve", review["id"])["items"][0]["verdict"] == "ready"
    print("A missing sheet held only its own verdict and left manual approval available")
