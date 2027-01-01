"""Kill the actual writer as a version sidecar is being published. The system does it when the file reaches a size, so the kill
comes in the middle of the write on a slow computer too."""
import json
import os
from pathlib import Path
import resource
import signal
import struct
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
example = Path(__file__).resolve().parents[2] / "fixtures" / "lantern.glb"


def command(*words):
    return [exe, *words, "--standalone"]


def call(*words):
    result = subprocess.run(command(*words), capture_output=True, timeout=45)
    assert result.returncode == 0, (result.returncode, result.stdout[:400])
    return json.loads(result.stdout)


with tempfile.TemporaryDirectory() as root:
    root = Path(root)
    os.environ["CATKIT_LIBRARY"] = str(root / "library")
    os.environ["CATKIT_PACK"] = "Workshop"
    pack = call("pack", "create", "Workshop")
    folder = root / "library/packs" / pack["id"]
    original = call("model", "import", example)["items"][0]
    version = folder / "models" / original["id"] / (original["version"]["id"] + ".glb")
    original_json = (folder / "pack.json").read_bytes()

    # An unused buffer view lengthens the write without adding triangles.
    data = example.read_bytes()
    end = 20 + struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:end])
    payload = data[end + 8:] + bytes(8 << 20)
    doc["buffers"][0]["byteLength"] = len(payload)
    doc["bufferViews"].append({"buffer": 0, "byteOffset": len(data) - end - 8, "byteLength": 8 << 20})
    body = json.dumps(doc).encode()
    body += b" " * (-len(body) % 4)
    large = root / "large.glb"
    large.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28 + len(body) + len(payload),
                                  len(body), b"JSON") + body + struct.pack("<I4s", len(payload), b"BIN\0") + payload)
    for most in [1 << 20, 4 << 20, 8 << 20]:
        prior = set(version.parent.iterdir())
        done = subprocess.run(command("model", "import", large, "--model", "Lantern"), capture_output=True, timeout=120,
                              preexec_fn=lambda: resource.setrlimit(resource.RLIMIT_FSIZE, (most, most)))
        assert done.returncode == -signal.SIGXFSZ, (done.returncode, done.stdout[:400], done.stderr[:400])
        left = [p for p in version.parent.iterdir() if p not in prior]
        assert [".blood-tmp-" in p.name and p.stat().st_size == most for p in left] == [True], left
        assert (folder / "pack.json").read_bytes() == original_json
        assert version.read_bytes() == data
        assert call("model", "list")["total"] == 1
    changed = call("model", "import", example, "--model", "Lantern")
    assert changed["items"][0]["version"]["number"] == 2
    print("Three interrupted imports preserved the previous model and lock recovery passed")
