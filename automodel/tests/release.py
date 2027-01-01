"""Load the actual deployed GLBs and verify their provenance against a private library."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

from fbx_compare import read, settings
from zip_compare import glb

root = Path(__file__).resolve().parents[2]
exe = Path(sys.argv[1]).resolve()
helper = exe.with_name("small.exe" if os.name == "nt" else "small")
godot = os.environ.get("AUTOMODEL_GODOT", "godot")


def call(*args):
    result = subprocess.run([exe, *args, "--standalone"], capture_output=True, timeout=60)
    assert result.returncode == 0, (args, result.stdout[:300], result.stderr[:100])
    return json.loads(result.stdout)


def validate(path):
    query = {"check": base64.b64encode(path.read_bytes()).decode()}
    result = subprocess.run([helper, "--job", "30"], input=json.dumps(query).encode(),
                            capture_output=True, check=True, timeout=40)
    report = json.loads(result.stdout)["validator"]
    assert report["errors"] == 0, (path, report["issues"][:3])


with tempfile.TemporaryDirectory() as temporary:
    stage = Path(temporary)
    os.environ["AUTOMODEL_LIBRARY"] = str(stage / "library")
    os.environ["AUTOMODEL_PACK"] = "Workshop"
    key = call("pack", "create", "Workshop")["id"]
    folder = stage / "library/packs" / key
    call("pack", "edit", "--license", "CC0-1.0")
    call("model", "import", root / "fixtures/lantern.glb", root / "fixtures/rock-large.glb")
    items = [{"model": "Lantern"}, {"model": "Rock-large", "position": [2, 0, 0]},
             {"model": "Lantern", "position": [-2, 0, 0], "rotation": [0, 45, 0]}]
    call("scene", "arrange", "--add", json.dumps(items))
    originals = {p: p.read_bytes() for p in folder.glob("models/*/*.glb")}
    assert len(originals) == 2
    # A source file is opaque to the exporter. Its bytes and Godot marker
    # must ship beside the GLB without exposing unrelated hidden files.
    book = folder / "pack.json"
    data = json.loads(book.read_bytes())
    lantern = next(m for m in data["models"] if m["name"].lower() == "lantern")
    revision = next(v for v in lantern["versions"] if v["id"] == lantern["current"])
    revision["blend"] = True
    source = folder / "models" / lantern["id"] / (lantern["current"] + ".blend")
    source.write_bytes(b"source bytes")
    book.write_text(json.dumps(data))
    archive = stage / "draft.zip"
    result = call("pack", "release", "--wip", "--to", archive)
    assert result["fbx"]["made"] == 2, result
    with zipfile.ZipFile(archive) as z:
        assert z.testzip() is None
        assert b"FBX/ approximates glass and roughness. GLB/ keeps the full material." in z.read("README.txt")
        assert len(z.namelist()) == result["files"]
        manifest = json.loads(z.read("manifest.json"))
        assert z.read("Blend/lantern.blend") == source.read_bytes()
        assert z.read("Blend/.gdignore") == b""
        assert next(r for r in manifest["files"] if r["path"] == "Blend/.gdignore")["kind"] == "godot-ignore"
        entry = next(m for m in manifest["pieces"] if m["modelId"] == lantern["id"])
        assert entry["files"][-2:] == ["Blend/lantern.blend", "Previews/lantern.png"]
        for row in manifest["files"]:
            data = z.read(row["path"])
            assert len(data) == row["bytes"]
            assert hashlib.sha256(data).hexdigest() == row["sha256"]
        z.extractall(stage)
    # GLB export needs geometry only, even if the shape uses a separate mesh.
    outside = stage / "single"
    outside.mkdir()
    blocked = dict(os.environ, VK_DRIVER_FILES=os.devnull, VK_ICD_FILENAMES=os.devnull,
                   __EGL_VENDOR_LIBRARY_FILENAMES=os.devnull, LIBGL_DRIVERS_PATH=os.devnull)
    for key in ("DISPLAY", "WAYLAND_DISPLAY"):
        blocked.pop(key, None)
    subprocess.run([exe, "model", "export", "Lantern", "Rock-large", "--standalone", "--to", outside],
                   env=blocked, capture_output=True, timeout=45, check=True)
    for exported in ("lantern.glb", "rock-large.glb"):
        assert (outside / exported).read_bytes() == (stage / "GLB" / exported).read_bytes()
    assert all(path.read_bytes() == data for path, data in originals.items())
    assert not json.loads((folder / "pack.json").read_text())["releases"]
    check = {"pieces": []}
    for file in ["GLB/lantern.glb", "GLB/rock-large.glb", manifest["scene"]["glb"]]:
        path = stage / file
        validate(path)
        check["pieces"].append({"id": path.stem, "file": str(path)})
    rigs = ["humanoid-adult", "jointed-critter", "expressive-head", "skinned-worm"]
    call("model", "import", *[root / "fixtures" / f"{name}.glb" for name in rigs])
    call("model", "export", *rigs, "--to", outside)
    for name in rigs:
        path = outside / f"{name}.glb"
        validate(path)
        check["pieces"].append({"id": name, "file": str(path)})
    (stage / "project.godot").write_text("config_version=5\n")
    exports = sorted((stage / "FBX").rglob("*.fbx"))
    assert len(exports) == 2
    facts = stage / "fbx.jsonl"
    subprocess.run([godot, "--headless", "--path", stage, "--script",
                    Path(__file__).with_name("fbx_import.gd").resolve(), "--", facts, *exports],
                   check=True, timeout=45)
    for path, line in zip(exports, facts.read_text().splitlines(), strict=True):
        raw = path.read_bytes()
        assert settings(raw) == dict(UpAxis=1, UpAxisSign=1, FrontAxis=2, FrontAxisSign=1,
                                     CoordAxis=0, CoordAxisSign=1, UnitScaleFactor=100)
        decoded = stage / "roundtrip.glb"
        assert read(helper, raw, decoded) == 0
        info = glb(decoded.read_bytes(), imported=True)
        assert info["triangles"] == json.loads(line)["triangles"] > 0
    (stage / "input.json").write_text(json.dumps(check))
    subprocess.run([godot, "--headless", "--path", stage, "--script",
                    root / "scripts/godot_pack_check.gd", "--", stage / "input.json",
                    stage / "report.json"], check=True, timeout=45)
    results = json.loads((stage / "report.json").read_text())["pieces"]
    for piece, triangles in zip(results[:3], (158, 200, 516), strict=True):
        print(piece["id"], piece.get("triangles"), piece.get("collision", {}).get("shapes"))
        assert not piece["importErrors"], piece["importErrors"]
        assert piece["triangles"] == triangles
        if piece["id"] in ("lantern","rock-large"):
            assert piece["collision"]["shapes"]

    assert [r["id"] for r in results[3:]] == rigs
    for piece in results[3:]:
        shapes = piece["collision"]["shapes"]
        print(piece["id"], [(s["body"], s["class"]) for s in shapes])
        assert all(s["drift"]["move"] < 1e-5 and s["drift"]["turn"] < 1e-5 for s in shapes)
        if piece["id"] == "jointed-critter":
            assert len(shapes) == 4 and all(s["class"] == "BoxShape3D" for s in shapes)
        else:
            assert len(shapes) == 1 and shapes[0]["class"] == "CapsuleShape3D"
            assert shapes[0]["body"] == "AnimatableBody3D"
