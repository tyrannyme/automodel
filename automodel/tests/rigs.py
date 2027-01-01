"""Use the public joint, sparse morph and texture fixtures in a real release."""
import base64
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import zipfile

from PIL import Image, ImageChops

exe = Path(sys.argv[1]).resolve()
fixtures = Path(__file__).resolve().parents[2] / "fixtures"


def call(*args):
    result = subprocess.run([exe, *args], capture_output=True, timeout=60)
    data = json.loads(result.stdout)
    assert result.returncode in (0, 8) and "error" not in data, (args, data)
    return data


def gltf(data):
    return json.loads(data[20:20 + struct.unpack_from("<I", data, 12)[0]])


def check_time(image, x, y, ms):
    # Read the seven rows of each letter directly from the saved picture.
    glyphs = dict(zip("0123456789 MS", [
        (62,81,73,69,62), (0,66,127,64,0), (98,81,73,73,70), (34,65,73,73,54),
        (24,20,18,127,16), (39,69,69,69,57), (60,74,73,73,48), (1,113,9,5,3),
        (54,73,73,73,54), (6,73,73,41,30), (0,0,0,0,0), (127,2,12,2,127), (38,73,73,73,50)
    ]))
    for i, letter in enumerate(f"{ms} MS"):
        columns = tuple(sum((image.getpixel((x+14+i*12+col*2, y+8+row*2))[0] > 128) << row
                            for row in range(7)) for col in range(5))
        assert columns == glyphs[letter], (x, y, ms, letter, columns)


with tempfile.TemporaryDirectory() as temp:
    dest = Path(temp)
    os.environ.update(AUTOMODEL_LIBRARY=str(dest / "library"), AUTOMODEL_PACK="Stage")
    call("pack", "create", "Stage")
    for name, stem in [("Actor", "skinned-worm"), ("Face", "expressive-head")]:
        call("model", "import", fixtures / (stem + ".glb"), "--name", name)
        play = call("model", "play", name, "--to", dest)
        for clip in play["clips"]:
            assert ("loopGap" in clip) == clip["loop"]
            if clip["name"] in ("grin", "blink"):
                assert clip["expression"] >= .01 and not any("no visible" in d for d in clip["defects"])
        with Image.open(play["file"]) as im:
            w = im.width // 6
            assert im.height >= w * 4
            for y in range(0, im.height, w * 2):
                clip = play["clips"][y // (2*w)]
                for frame in range(6):
                    ms = int(clip["seconds"] * 1000 * frame / (6 if clip["loop"] else 5) + .5)
                    for view in (y, y+w):
                        check_time(im, w*frame, view, ms)
                first = im.crop((0, y+30, w, y+w)).convert("RGB")
                mid = im.crop((w*2, y+30, w*3, y+w)).convert("RGB")
                # Grin holds weight 1 at both keys. Blink opens and closes.
                moving = ImageChops.difference(first, mid).getbbox() is not None
                assert moving == (name != "Face" or y != 512), (name, y)
    for rig in ["adult", "chibi"]:
        call("model", "import", fixtures / f"humanoid-{rig}.glb", "--name", rig)
    call("scene", "create", "Square")
    objects = [
        {"model": "Actor", "pose": {"clip": "sway", "seconds": 0.3}},
        {"model": "Actor", "position": [2, 0, 0]},
        {"model": "Face", "position": [1, 1, 0], "pose": {"clip": "grin", "seconds": 0.2}},
    ]
    call("scene", "arrange", "Square", "--add", json.dumps(objects))
    archive = call("pack", "release", "--wip", "--no-fbx", "--to", dest / "draft.zip")
    with zipfile.ZipFile(archive["file"]) as z:
        manifest = json.loads(z.read("manifest.json"))
        pieces = {item["name"]: item for item in manifest["pieces"]}
        assert pieces["Face"]["expressions"] == ["blink", "smile"]
        assert "skeleton" not in pieces["Actor"] and "expressions" not in pieces["Actor"]
        assert all(pieces[rig].get("skeleton") == "humanoid" for rig in ("adult", "chibi")), pieces.keys()
        exported = dest / "character.glb"
        call("model", "export", "adult", "--to", exported)
        assert exported.read_bytes() == z.read("GLB/adult.glb")
        body = next(n for n in gltf(exported.read_bytes())["nodes"] if n.get("name") == "Collision")
        assert body["extensions"]["OMI_physics_body"]["motion"]["type"] == "kinematic"
        data = z.read(manifest["scene"]["glb"])
    doc = gltf(data)
    assert len(doc["skins"]) == 3 and len(doc["animations"]) == 8
    assert set(doc["skins"][0]["joints"]).isdisjoint(doc["skins"][1]["joints"])
    assert any("weights" in n for n in doc["nodes"])
    assert any("sparse" in a for a in doc["accessors"])
    query = {"check": base64.b64encode(data).decode()}
    helper = exe.with_name("small.exe" if os.name == "nt" else "small")
    result = subprocess.run([helper, "--job", "30"], input=json.dumps(query).encode(),
                            capture_output=True, check=True, timeout=40)
    report = json.loads(result.stdout)["validator"]
    assert report["errors"] == 0, report["issues"][:3]
    print("Different poses, sparse expressions, three independent rigs and eight clips validated")
