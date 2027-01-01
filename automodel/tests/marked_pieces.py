"""Two loose triangles, one held in a different place by a clip."""
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()


def cli(*args):
    call = subprocess.run([exe, *args, "--standalone"], capture_output=True, timeout=30)
    assert call.returncode in (0, 8), (args, call.stdout[:400], call.stderr[:400])
    return json.loads(call.stdout)


def triangles():
    # The entire node moves two metres left. Its right triangle then covers the old left one.
    data = struct.pack("<26f", 0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0, 3, 0, 0, 2, 1, 0,
                       0, 1, 0, 0, 0, -2, 0, 0)
    doc = dict(asset={"version": "2.0"}, scene=0, scenes=[dict(nodes=[0])],
               nodes=[dict(name="Flags", mesh=0)],
               meshes=[dict(primitives=[dict(attributes=dict(POSITION=0))])],
               buffers=[dict(byteLength=len(data))],
               bufferViews=[dict(buffer=0, byteOffset=i, byteLength=n) for i, n in [(0, 72), (72, 8), (80, 24)]],
               accessors=[dict(bufferView=0, componentType=5126, type="VEC3", count=6, min=[0, 0, 0], max=[3, 1, 0]),
                          dict(bufferView=1, componentType=5126, type="SCALAR", count=2, min=[0], max=[1]),
                          dict(bufferView=2, componentType=5126, type="VEC3", count=2)],
               animations=[dict(name="Slide", samplers=[dict(input=1, output=2)],
                                channels=[dict(sampler=0, target=dict(node=0, path="translation"))])])
    payload = json.dumps(doc).encode()
    payload += b" " * (-len(payload) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(payload) + len(data), len(payload), b"JSON")
            + payload + struct.pack("<I4s", len(data), b"BIN\0") + data)


with tempfile.TemporaryDirectory() as tmp:
    library = Path(tmp, "library")
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTOMODEL_PACK="Signs")
    source = Path(tmp, "Flags.glb")
    source.write_bytes(triangles())
    pack = cli("pack", "create", "Signs")
    m = cli("model", "import", source)["items"][0]
    marks = library / "packs" / pack["id"] / "remarks"
    marks.mkdir(exist_ok=True)
    path = marks / "00000001-0015-4000-8000-000000000031.json"
    when = "2026-01-02T03:30:00.000Z"
    view = dict(kind="model", name="Flags", id=m["id"], version=m["version"]["id"],
                pose=dict(clip="Slide", seconds=1), camera=dict(position=[0, 0, 3], target=[0, 0, 0],
                                                                projection="perspective", fov=36))
    mark = dict(mark=1, kind="note", color="red", at=[50, 50], place=[0.25, 0.25, 0],
                pointsAt=[dict(name="Flags", parts=["Flags"])])
    data = dict(id=path.stem, createdAt=when, updatedAt=when, state="waiting", text="This flag",
                marks=[mark], picks=[], answers=[], view=view, takenBy="Artist", takenAt=when)
    original = json.dumps(data).encode()
    path.write_bytes(original)
    picture = cli("remark", "view", path.stem, "--close")
    assert picture["pose"] == view["pose"] and picture["close"]["box"] == [37.5, 37.5, 62.5, 62.5]
    assert path.read_bytes() == original

    def hit():
        return cli("remark", "show", path.stem)["remark"]["marks"][0]["pointsAt"][0]

    assert hit()["piece"] == dict(number=2, of=2, size=[1, 1, 0], center=[2.5, .5, 0])
    view.pop("pose")
    path.write_text(json.dumps(data))
    assert hit()["piece"]["number"] == 1
    mark["place"] = [10, 10, 10]
    path.write_text(json.dumps(data))
    assert "piece" not in hit()
    print("Held pose, rest position, miss and untouched claim passed")
