"""Check generated skies, lighting and terrain with no installed library."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import zipfile

from PIL import Image, ImageChops, ImageStat

exe = Path(sys.argv[1]).resolve()


def call(*args):
    result = subprocess.run([exe, *args, "--standalone"], capture_output=True, check=False, timeout=45)
    assert result.returncode == 0, (args, result.stdout[:350], result.stderr[:180])
    return json.loads(result.stdout)


def capture(label, **edits):
    if edits:
        flags = [a for k, v in edits.items() for a in ("--" + k, json.dumps(v))]
        call("scene", "arrange", *flags)
    file = folder / (label + ".png")
    call("scene", "capture", "--width", "384", "--height", "216", "--to", file)
    with Image.open(file) as img:
        return img.convert("RGB")


def difference(a, b):
    return sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    os.environ.update(AUTOMODEL_LIBRARY=str(folder / "library"), AUTOMODEL_PACK="Island")
    call("pack", "create", "Island")
    call("scene", "create", "Shore")
    call("scene", "camera", "--position", "0", "1", "2", "--target", "0", "2", "0")
    sky = dict(top="#18345c", horizon="#7aaadd", clouds=0, stars=0, cloudSeed=5)
    clear = capture("clear", look=dict(gradient=sky, floor=dict(show="none")))
    stars = capture("stars", look=dict(gradient=dict(sky, stars=1)))
    clouds = capture("clouds", look=dict(gradient=dict(sky, clouds=.85)))
    assert difference(clouds, capture("repeat")) < .01
    other = capture("other", look=dict(gradient=dict(sky, clouds=.85, cloudSeed=12)))
    assert difference(clear, stars) > .01
    assert difference(clear, clouds) > 3 and difference(other, clouds) > 2
    call("scene", "camera", "--position", "0", "3", "6", "--target", "0", "0", "0")
    terrain = dict(shape="disc", width=5, depth=4, center=[0, 0], topColor="#568444",
                   sideColor="#7d5634", thickness=.6, hills=dict(height=.25, scale=2, seed=4))
    island = capture("island", terrain=terrain, look=dict(gradient=sky))
    r, g, b = island.getpixel((192, 108))
    assert g > r and g > b
    # All four presets use the same seeded placement, with two blend modes.
    flakes = dict(name="Weather", center=[0, 1, 0], bounds=[3, 1, .5],
                  count=240, color="#ff8030", size=.16, speed=1, seed=13)
    for preset in ("snow", "fireflies", "embers", "dust"):
        frame = capture(preset, particles=[dict(flakes, preset=preset)])
        assert difference(island, frame) > .15, preset
    assert difference(frame, capture("dust-repeat")) < .01
    hidden = dict(flakes, preset="snow", center=[0, -1, 0], bounds=[.5, .1, .1])
    assert difference(island, capture("hidden", particles=[hidden])) < .01
    call("effects", "save", "fires", "--starter")
    torch = dict(set="fires", effect="torch", position=[0, 1, 0], size=2)
    fire = capture("fire", particles=[], effects=[torch])
    assert difference(island, fire) > .01
    assert difference(island, capture("removed", effects=[])) < .01
    print("Weather, depth, repeatability and a saved effect passed")

    lamps = [dict(type="point", name="Lamp", position=[0, 1, 0], color="#ff7050",
                  intensity=15, distance=6, decay=2)]
    lit = capture("lit", lights=lamps)
    assert lit.getpixel((192, 108))[0] > r + 15
    sea = capture("water", water=dict(shape="rectangle", width=20, depth=15, center=[0, 0],
                                      color="#1d69dd", level=-.2, opacity=.88))
    assert difference(island, sea) > 5
    call("model", "import", Path(__file__).resolve().parents[2] / "fixtures/lantern.glb")
    call("scene", "arrange", "--add", json.dumps([dict(model="Lantern")]))  # a release shows a scene with a model in it
    call("pack", "release", "--wip", "--no-fbx", "--to", folder / "land.zip")
    with zipfile.ZipFile(folder / "land.zip") as z:
        raw = z.read("Scenes/shore.glb")
        doc = json.loads(raw[20:20 + int.from_bytes(raw[12:16], "little")])
        names = [n.get("name") for n in doc["nodes"]]
        assert {"Terrain", "Water"} < set(names), names
        top, water = (doc["meshes"][doc["nodes"][names.index(n)]["mesh"]]["primitives"] for n in ("Terrain", "Water"))
        assert doc["materials"][water[0]["material"]]["alphaMode"] == "BLEND"
        assert max(doc["accessors"][p["attributes"]["POSITION"]]["max"][1] for p in top) > 0
    print("Seeded skies, stars, terrain, point light and water passed")

    # Exposure scales with the file. Bright ground reflections must not
    # become a sun, even when brighter than the actual source overhead.
    for exponent in (129, 132):
        raw = bytearray(bytes([128, 128, 128, exponent]) * (32 * 16))
        raw[-4:] = bytes([128, 128, 128, exponent + 8])
        hdr = folder / f"sky-{exponent}.hdr"
        header = b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 16 +X 32\n"
        hdr.write_bytes(header + raw)
        assert "sun" not in call("sky", "add", hdr)
        start = (32*4 + 16)*4
        raw[start:start+4] = bytes([128, 64, 32, exponent + 7])
        hdr.write_bytes(header + raw)
        imported = call("sky", "add", hdr)
        sun = imported["sun"]
        assert abs(sun["azimuth"] - 84.375) < .06 and abs(sun["elevation"] - 39.375) < .06, sun
        assert sun["color"].lower() == "#ffbc89" and sun["intensity"] > 0, sun
        if exponent == 129:
            first = sun
        else:
            assert first == sun
    print("HDR brightness, sun position, light colour and ground reflection passed")
