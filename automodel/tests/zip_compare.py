"""Check a pair of game archives and render every matched GLB from two directions."""
import argparse
import collections
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import tempfile
import zipfile


def glb(data, *, imported=False):
    assert data[:4] == b"glTF" and struct.unpack_from("<I", data, 8)[0] == len(data)
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20+length])
    binary = memoryview(data)[28+length:]

    def payload(i):
        v = doc["bufferViews"][i]
        start = v.get("byteOffset", 0)
        return binary[start:start+v["byteLength"]]

    def raw(i):
        a = doc["accessors"][i]
        if "bufferView" not in a:
            raise ValueError("accessor has no storage")
        v = doc["bufferViews"][a["bufferView"]]
        width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)[a["type"]]
        size = width * {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}[a["componentType"]]
        stride = v.get("byteStride", size)
        start = a.get("byteOffset", 0)
        block = payload(a["bufferView"])
        n = a["count"]
        content = block[start:start+n*size] if size == stride else b"".join(
            block[start+j*stride:start+j*stride+size] for j in range(n))
        assert len(content) == n * size
        return a, content

    def stream(i):
        a, content = raw(i)
        return a["type"], a["componentType"], a["count"], hashlib.sha256(content).digest()

    def color_stream(prim):
        # A compacted mesh may share a vertex buffer across primitives. Compare
        # the colour actually seen at each triangle corner, in drawing order.
        a, content = raw(prim["attributes"]["COLOR_0"])
        width = {"VEC3": 3, "VEC4": 4}[a["type"]]
        kind, scale = {5121: ("B", 255), 5123: ("H", 65535), 5126: ("f", 1)}[a["componentType"]]
        table = [bytes(max(0, min(255, round(v * 255 / scale))) for v in row)
                 + (b"\xff" if width == 3 else b"") for row in struct.iter_unpack("<" + kind * width, content)]
        if "indices" in prim:
            indices, block = raw(prim["indices"])
            fmt = {5121: "<B", 5123: "<H", 5125: "<I"}[indices["componentType"]]
            values = (table[i] for i, in struct.iter_unpack(fmt, block))
        else:
            values = table
        return hashlib.sha256(b"".join(values)).digest()

    def reference(node):
        return doc["nodes"][node].get("name", node)

    binds = []
    joints = []
    if imported and doc.get("skins"):
        from bind_pose import IDENTITY, mesh_inverses, multiply
        bases = mesh_inverses(doc)
    for index, skin in enumerate(doc.get("skins", [])):
        pose = stream(skin["inverseBindMatrices"]) if "inverseBindMatrices" in skin else None
        names = [reference(i) for i in skin["joints"]]
        joints.append((names, pose))
        if imported:
            matrices = (struct.iter_unpack("<16f", raw(skin["inverseBindMatrices"])[1])
                        if pose else [IDENTITY] * len(names))
            for name, matrix in zip(names, matrices, strict=True):
                binds.extend((name, multiply(matrix, basis)) for basis in bases[index])
    tracks = []
    clips = []
    for clip in doc.get("animations", []):
        channels = [(reference(c["target"]["node"]), c["target"]["path"], c["sampler"])
                    for c in clip["channels"]]
        keys = [(s.get("interpolation", "LINEAR"), stream(s["input"]), stream(s["output"]))
                for s in clip["samplers"]]
        tracks.append((clip.get("name"), channels, keys))
        end = max(t for s in clip["samplers"] for t, in struct.iter_unpack("<f", raw(s["input"])[1]))
        clips.append((clip.get("name"), round(end, 5)))
    colors = []
    triangles = 0
    for node in doc.get("nodes", []):
        if "mesh" not in node:
            continue
        for prim in doc["meshes"][node["mesh"]]["primitives"]:
            a = prim["attributes"]
            if imported:
                assert prim.get("mode", 4) == 4
                triangles += doc["accessors"][prim.get("indices", a["POSITION"])]["count"] // 3
            if "COLOR_0" in a:
                colors.append(color_stream(prim))
    textures = [hashlib.sha256(payload(i["bufferView"])).digest() if "bufferView" in i
                else i.get("uri") for i in doc.get("images", [])]
    materials = [{k: v for k, v in m.items() if k not in ("name", "extras")}
                 for m in doc.get("materials", [])]
    materials = json.loads(json.dumps(materials), parse_float=lambda v: struct.unpack("<f", struct.pack("<f", float(v)))[0])
    if imported:
        # The FBX readers may visit parts, bones and takes in a different order.
        return dict(colors=sorted(colors), materials=sorted(json.dumps(m, sort_keys=True) for m in materials),
                    textures=sorted(textures), triangles=triangles, joints=sorted(n for n, _ in binds),
                    binds=sorted(binds), clips=sorted(clips))
    shapes = doc.get("extensions", {}).get("OMI_physics_shape", {}).get("shapes", [])
    return dict(colors=colors, textures=textures, materials=materials, joints=joints, clips=clips, tracks=tracks,
                collision=collections.Counter(s["type"] for s in shapes))


def inspect(archive):
    assert len(archive.namelist()) == len(set(archive.namelist()))
    assert archive.testzip() is None
    data = json.loads(archive.read("manifest.json"))
    for row in data["files"]:
        content = archive.read(row["path"])
        assert len(content) == row["bytes"]
        assert hashlib.sha256(content).hexdigest() == row["sha256"]
    pieces = {p["modelId"]: next(f for f in p["files"] if f.lower().endswith(".glb"))
              for p in data["pieces"]}
    if data.get("scene", {}).get("glb"):
        pieces[None] = data["scene"]["glb"]
    assert len(pieces) == len(set(pieces.values()))
    assert set(pieces.values()) == {name for name in archive.namelist() if name.lower().endswith(".glb")}
    return pieces


def render(renderer, folders):
    if folders:
        subprocess.run([renderer, *folders], check=True, timeout=900)
    for folder in folders:
        if (folder / "error").exists():
            yield None
        else:
            def metric(path):
                total, peak = map(int, path.read_text().split())
                return (total * 100 / (2 * 256 * 256 * 3 * 255), peak)
            yield metric(folder / "result"), {
                file.name: metric(file) for file in folder.glob("pose-*") if not file.suffix
            }


def compare(left, right, renderer, work):
    with zipfile.ZipFile(left) as a, zipfile.ZipFile(right) as b:
        ma, mb = inspect(a), inspect(b)
        result = dict(missing=sorted(set(a.namelist()) - set(b.namelist())),
                      extra=sorted(set(b.namelist()) - set(a.namelist())), sizes={}, models=[],
                      modelsMissing=sorted(ma.keys() - mb.keys(), key=str), modelsExtra=sorted(mb.keys() - ma.keys(), key=str))
        for name in sorted(set(a.namelist()) & set(b.namelist())):
            x, y = a.getinfo(name).file_size, b.getinfo(name).file_size
            if x != y:
                result["sizes"][name] = [x, y]
            if name == "LICENSE.txt":
                result["license"] = a.read(name) == b.read(name)
        return compare_meshes(result, ma, mb, a.read, b.read, renderer, work)


def compare_exports(reply, right, renderer, work):
    """Compare the output of model export when a pack cannot be released."""
    files = json.loads(reply.read_bytes())["files"]
    with zipfile.ZipFile(right) as archive:
        mb = inspect(archive)
        mb.pop(None, None)
        data = json.loads(archive.read("manifest.json"))
        names = {p["name"]: p["modelId"] for p in data["pieces"]}
        assert len(names) == len(data["pieces"])
        ma = {names[row["model"]]: row["file"] for row in files}
        assert len(files) == len(ma) and ma.keys() == mb.keys()
        result = dict(models=[], standalone=True)
        return compare_meshes(result, ma, mb, lambda f: Path(f).read_bytes(), archive.read, renderer, work)


def compare_meshes(result, ma, mb, read_a, read_b, renderer, work):
    pairs = []
    for model in sorted(ma.keys() & mb.keys(), key=str):
        name = ma[model]
        old, new = read_a(name), read_b(mb[model])
        first, second = glb(old), glb(new)
        entry = dict(path=name, target=mb[model], bytes=[len(old), len(new)], changed=[k for k in first if first[k] != second[k]])
        if "collision" in entry["changed"]:
            entry["shapes"] = [first["collision"], second["collision"]]
        if "clips" in entry["changed"]:
            entry["clips"] = [first["clips"], second["clips"]]
        result["models"].append(entry)
        folder = work / str(len(pairs))
        folder.mkdir()
        (folder / "a.glb").write_bytes(old)
        (folder / "b.glb").write_bytes(new)
        pairs.append(folder)
    for batch in range(0, len(pairs), 50):
        for i, score in enumerate(render(renderer, pairs[batch:batch+50]), batch):
            entry = result["models"][i]
            if (pairs[i] / "empty").exists():
                entry["empty"] = True
            if score is None:
                entry["pixels"] = None
            else:
                entry["pixels"], entry["poses"] = score
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--standalone", action="store_true", help="left is the JSON reply to model export")
    parser.add_argument("--save", type=Path, help="keep models and differing frames in a new folder")
    parser.add_argument("left", type=Path)
    parser.add_argument("right", type=Path)
    parser.add_argument("renderer", type=Path)
    args = parser.parse_args()
    run = compare_exports if args.standalone else compare
    if args.save:
        args.save.mkdir(mode=0o700)
        result = run(args.left, args.right, args.renderer.resolve(), args.save)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            result = run(args.left, args.right, args.renderer.resolve(), Path(tmp))
    print(json.dumps(result, indent=2))
    if any(m["pixels"] is None for m in result["models"]):
        raise SystemExit("A model could not be drawn")
