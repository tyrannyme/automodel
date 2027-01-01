"""Playback measurements, automatic verdicts and full-size review views."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
fixtures = Path(__file__).resolve().parents[2] / "fixtures"


def cli(*args):
    result = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=60)
    assert result.returncode in (0, 8), (args, result.stdout[:400], result.stderr[:400])
    return json.loads(result.stdout)


def broken_loop(output, drop=.1):
    # Keep the fixture's skeleton and key times. The base sinks, then jumps on looping.
    data = (fixtures / "skinned-worm.glb").read_bytes()
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:end])
    binary = bytearray(data[end:])
    clip = doc["animations"][0]
    track = doc["accessors"][clip["samplers"][0]["output"]]
    offset = 8 + doc["bufferViews"][track["bufferView"]].get("byteOffset", 0) + track.get("byteOffset", 0)
    clip["channels"] = clip["channels"][:1]
    clip["samplers"] = clip["samplers"][:1]
    clip["extras"] = {"loop": True}
    doc["animations"] = [clip]
    for i in range(track["count"]):
        struct.pack_into("<fff", binary, offset + i * 12, 0, -i * drop, 0)
    payload = json.dumps(doc).encode()
    payload += b" " * (-len(payload) % 4)
    header = struct.pack("<4sIII4s", b"glTF", 2, 20 + len(payload) + len(binary), len(payload), b"JSON")
    output.write_bytes(header + payload + binary)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    os.environ.update(AUTOMODEL_LIBRARY=str(root / "lib"), AUTOMODEL_PACK="Rigs")
    cli("pack", "create", "Rigs", "--triangle-budget", "100000")
    cli("model", "import", fixtures / "expressive-head.glb", "--name", "Head")
    review = cli("review", "start", "Head")
    item = review["items"][0]
    assert item["measured"]
    for view in ("playback", "portrait", "expressions"):
        assert view in item["views"]
        result = cli("review", "view", review["id"], "Head", view)
        assert result["shown"] == ["Head"] and len(result["images"]) == 1
    file = root / "Fault.glb"
    broken_loop(file)
    cli("model", "import", file)
    clip = cli("model", "play", "Fault")["clips"][0]
    assert clip["loopGap"]["move"] == 1.2 and clip["lowest"] < -.02, clip
    assert len(clip["defects"]) == 2, clip
    review = cli("review", "start", "Fault")
    assert review["settled"][0]["defects"] == clip["defects"], review
    still = root / "Still.glb"
    broken_loop(still, 0)
    cli("model", "import", still)
    clip = cli("model", "play", "Still")["clips"][0]
    assert any("no visible" in problem for problem in clip["defects"]), clip
    fx = dict(kinds=dict(dot=dict(shape="glow", colors=["FFFFFF", "888888"], radius=[60, 0], life=[12, 24])),
              effects=dict(flash=dict(emit=[dict(kind="dot", count=6)])))
    cli("effects", "save", "sparks", "--input", json.dumps(fx))
    review = cli("review", "start", "--set", "sparks", "--effects", "flash")
    result = cli("review", "view", review["id"], "flash", "playback")
    assert result["shown"] == ["flash"] and len(result["images"]) == 2
    print("Loop discontinuity, ground, verdict, expressions, portrait and effect playback passed")
