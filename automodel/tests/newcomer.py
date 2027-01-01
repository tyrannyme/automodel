"""Build the guide's crate and exercise the defaults a new pack relies on."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from PIL import Image

exe = Path(sys.argv[1]).resolve()
guide = (Path(__file__).resolve().parents[2] / "guide/flesh.md").read_text()


def call(*args):
    proc = subprocess.run([exe, *args], capture_output=True, timeout=60)
    answer = json.loads(proc.stdout)
    assert proc.returncode in (0, 8) and "error" not in answer, (args, answer)
    return answer


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    os.environ.update(AUTOMODEL_PACK="Market", AUTOMODEL_LIBRARY=str(root / "library"))
    call("pack", "create", "Market")
    scripts = re.findall(r"```ts\n(.*?)```", guide, re.S)
    call("module", "save", "market_parts", "--code", next(x for x in scripts if "export const strap" in x))
    call("model", "plan", "--models", '[{"name":"Crate"},{"name":"Marker"}]')
    for color in ("#da4453", "#cd3445"):
        call("palette", "save", "Flags", "--colors", json.dumps([dict(name="Red", color=color), dict(name="Sky", color="#4a7bcd")]))
    assert call("palette", "list")["total"] == 1
    script = 'import {box} from "flesh";import {palette} from "pack";export default {Body:box(1,2,1).stand().color(palette.Red)}'
    code = next(x for x in scripts if 'import { board, strap }' in x)
    builds = [dict(model="Crate", code=code), dict(model="Marker", code=script)]
    assert call("model", "build", "--models", json.dumps(builds))["built"] == 2
    textures = call("model", "textures", "Crate", "--to", root / "maps")["items"]
    assert any("color" in x["uses"] for x in textures)
    for item in textures:
        with Image.open(item["file"]) as im:
            assert im.size == (item["width"], item["height"])
    call("model", "inspect", "Crate", "--to", root / "crate.png")
    # three.js r185, neutral tone mapping. Compare wood, iron and a recessed board.
    with Image.open(root / "crate.png") as im:
        for pt, ref in [((200, 260), (181, 121, 71)), ((200, 503), (4, 12, 21)),
                        ((380, 157), (136, 84, 37))]:
            pixel = im.getpixel(pt)
            assert max(abs(a-b) for a, b in zip(pixel, ref)) <= 8, (pt, pixel)
    call("scene", "arrange", "--add", '[{"model":"Marker","position":[1,0,0],"scale":2}]')
    scene = call("scene", "show", "Scene")
    assert scene["bounds"] == scene["objects"]["items"][0]["bounds"] == dict(min=[0,0,-1], max=[2,4,1])
    for color, channel in [("#00ff00", 1), ("#0000ff", 2)]:
        call("scene", "arrange", "--look", json.dumps(dict(floor=dict(show="plain", color=color))))
        view = call("scene", "camera", "--position", "1", "6", "6", "--target", "1", "1", "0")
        with Image.open(view["images"][0]) as im:
            pixel = im.getpixel((10, im.height - 10))
            assert pixel[channel] > max(pixel[0], pixel[3-channel])+50, pixel
    help_text = subprocess.check_output([exe,"scene","show","Scene","--help"], text=True)
    assert "--picture" in help_text and "--include" in help_text
    print("Palette defaults, texture export, crate colours, bounds, floor and contextual help passed")
