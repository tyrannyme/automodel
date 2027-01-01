"""Read and draw the FBX copies in two archives that should match."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zipfile

from zip_compare import glb, render


def settings(data):
    """Read the axis and unit properties directly from both binary FBX headers."""
    assert data[:23] == b"Kaydara FBX Binary  \0\x1a\0"
    version, = struct.unpack_from("<I", data, 23)
    header = struct.Struct("<IIIB" if version < 7500 else "<QQQB")

    def children(start, stop):
        while start + header.size <= stop:
            end, count, size, length = header.unpack_from(data, start)
            if not end:
                return
            at = start + header.size
            props = at + length
            assert props + size <= end <= stop
            yield data[at:props], props, size, end
            start = end

    start, stop = 27, len(data)
    for section in (b"GlobalSettings", b"Properties70"):
        _, at, size, stop = next(row for row in children(start, stop) if row[0] == section)
        start = at + size
    values = {}
    for name, at, size, end in children(start, stop):
        if name != b"P":
            continue
        for i in range(4):
            assert data[at] == ord("S")
            n, = struct.unpack_from("<I", data, at + 1)
            if not i:
                key = data[at+5:at+5+n].decode()
            at += 5 + n
        if key in ("UpAxis", "UpAxisSign", "FrontAxis", "FrontAxisSign", "CoordAxis", "CoordAxisSign", "UnitScaleFactor"):
            fmt = {ord("I"): "<i", ord("D"): "<d"}[data[at]]
            values[key], = struct.unpack_from(fmt, data, at + 1)
    assert len(values) == 7
    return values


def read(helper, data, target):
    job = dict(convert="fbx", name="model", data=base64.b64encode(data).decode())
    raw = subprocess.run([helper, "--job", "180"], input=json.dumps(job).encode(),
                         stdout=subprocess.PIPE, check=True, timeout=190).stdout
    header, _, content = raw.partition(b"\n")
    reply = json.loads(header)
    assert reply.get("size") == len(content), reply
    target.write_bytes(content)
    return len(reply.get("notes", []))


def compare(a, b, folder):
    left, right = [glb((folder / file).read_bytes(), imported=True) for file in ("a.glb", "b.glb")]
    left["settings"], right["settings"] = settings(a), settings(b)
    ma, mb = left.pop("binds"), right.pop("binds")
    row = dict(bytes=[len(a), len(b)], triangles=[left["triangles"], right["triangles"]],
               changed=[key for key in left if left[key] != right[key]])
    if left["joints"] == right["joints"]:
        row["bindMax"] = max((abs(x-y) for (_, p), (_, q) in zip(ma, mb)
                              for x, y in zip(p, q)), default=0)
    if "clips" not in row["changed"]:
        row["clips"] = len(left["clips"])
    return row


def files(z):
    manifest = json.loads(z.read("manifest.json"))
    return {p["modelId"]: f for p in manifest["pieces"] for f in p["files"] if f.lower().endswith(".fbx")}


def archives(left, right, helper, renderer, work):
    results = []
    with zipfile.ZipFile(left) as a, zipfile.ZipFile(right) as b, ThreadPoolExecutor(2) as workers:
        old, new = files(a), files(b)
        assert old.keys() == new.keys()
        models = sorted(old)
        for start in range(0, len(models), 25):
            with tempfile.TemporaryDirectory(dir=work) as tmp:
                folders = []
                for model in models[start:start+25]:
                    x, y = a.read(old[model]), b.read(new[model])
                    folder = Path(tmp) / str(len(results))
                    folder.mkdir()
                    folders.append(folder)
                    notes = list(workers.map(read, [helper, helper], [x, y],
                                             [folder / "a.glb", folder / "b.glb"]))
                    row = compare(x, y, folder)
                    row["notes"] = notes
                    results.append(row)
                for row, score in zip(results[start:], render(renderer, folders), strict=True):
                    if score is None:
                        raise RuntimeError("Could not draw an imported FBX")
                    row["pixels"], row["poses"] = score
                    if "clips" in row and row["clips"] != len(row["poses"]):
                        raise RuntimeError("A matching clip did not render")
    return results
