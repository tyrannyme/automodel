"""Independent copies of one mesh in a picture, a release and Godot."""
import io
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

from PIL import Image, ImageChops, ImageStat

exe = Path(sys.argv[1]).resolve()


def call(*args):
    out = subprocess.run([exe, *args], capture_output=True, timeout=80)
    assert out.returncode == 0, (args, out.stdout[:300], out.stderr[:200])
    return json.loads(out.stdout)


def panel(path, strip, optics=False, blend=False, nearest=None, edge_height=None):
    # A single quad in XY, facing the camera. Its UVs stay on the first ramp.
    doc = dict(asset=dict(version="2.0"), scene=0, scenes=[dict(nodes=[0])],
               nodes=[dict(mesh=0)], meshes=[dict(primitives=[dict(
                   attributes={"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}, indices=3, material=0)])],
               bufferViews=[], accessors=[])
    raw = bytearray()

    def add(data):
        doc["bufferViews"].append(dict(buffer=0, byteOffset=len(raw), byteLength=len(data)))
        raw.extend(data)
        raw.extend(bytes(-len(raw) % 4))

    for i, values in enumerate(([-.8,-.8,0, .8,-.8,0, .8,.8,0, -.8,-.8,0, .8,.8,0, -.8,.8,0],
                                [0,0,1]*6, [.25,.5]*6)):
        add(struct.pack(f"<{len(values)}f", *values))
        row = dict(bufferView=i, componentType=5126, count=6, type="VEC2" if i == 2 else "VEC3")
        if i == 0:
            row.update(min=[-.8,-.8,0], max=[.8,.8,0])
        doc["accessors"].append(row)
    add(struct.pack("<6H", *range(6)))
    doc["accessors"].append(dict(bufferView=3, componentType=5123, count=6, type="SCALAR"))
    pbr = dict(metallicFactor=0, roughnessFactor=1)
    if strip:
        img = Image.new("RGBA", (strip * 2, edge_height or 64), (0, 128, 0, 255))
        if edge_height:
            img.paste((128, 0, 0, 255), (0, 0, strip, edge_height))
            struct.pack_into("<12f", raw, doc["bufferViews"][2]["byteOffset"], *([.49999, .5]*6))
        else:
            for y in range(64):
                t = min(1, max(0, (y-2)/59))
                img.paste((round(64+t*128), 0, 0, 255), (0, y, strip, y+1))
        if optics:
            # Transparent glass is neutral. Green glass would absorb blue.
            img.paste((255, 255, 255, 255), (6, 0, 8, 64))
            pbr["roughnessFactor"] = 0
        data = io.BytesIO()
        img.save(data, "PNG")
        add(data.getvalue())
        doc.update(images=[dict(bufferView=4, name="Panel Paint", mimeType="image/png")], textures=[dict(source=0)])
        pbr["baseColorTexture"] = dict(index=0)
        if nearest is not None:
            doc["samplers"] = [dict(magFilter=9728 if nearest else 9729, minFilter=9984 if nearest else 9987)]
            doc["textures"][0]["sampler"] = 0
        if strip == 4:
            # The first UVs point to green, the selected set to the red ramp.
            add(struct.pack("<12f", *([.75, .5] * 6)))
            doc["accessors"].append(dict(doc["accessors"][2], bufferView=5))
            attrs = doc["meshes"][0]["primitives"][0]["attributes"]
            attrs.update(TEXCOORD_0=4, TEXCOORD_1=2)
            pbr["baseColorTexture"]["texCoord"] = 1
    else:
        pbr["baseColorFactor"] = [1,0,0,1]
    doc.update(materials=[dict(name="Wood", pbrMetallicRoughness=pbr)], buffers=[dict(byteLength=len(raw))])
    if blend:
        doc["materials"][0]["alphaMode"] = "BLEND"
        doc["materials"][0]["doubleSided"] = True
        pbr["baseColorFactor"][3] = .42
    if optics:
        # A sheet in front of blue. The transformed UVs select green on
        # the left and clear glass on the right.
        prim = doc["meshes"][0]["primitives"][0]
        del prim["indices"]
        pbr["baseColorTexture"].update(texCoord=0, extensions={
            "KHR_texture_transform": dict(texCoord=1, offset=[.5, 0], scale=[.5, 1])})
        uv = [.1,.5, .9,.5, .9,.5, .1,.5, .9,.5, .1,.5]
        struct.pack_into("<12f", raw, doc["bufferViews"][2]["byteOffset"], *uv)
        mask = Image.new("RGB", (8, 64), (0, 255, 0))
        mask.paste((255, 0, 0), (6, 0, 8, 64))
        data = io.BytesIO()
        mask.save(data, "PNG")
        add(data.getvalue())
        doc["images"].append(dict(bufferView=6, mimeType="image/png"))
        doc["textures"].append(dict(source=1))
        doc["extensionsUsed"] = ["KHR_materials_transmission", "KHR_texture_transform"]
        doc["materials"][0]["extensions"] = {"KHR_materials_transmission": dict(
            transmissionFactor=1, transmissionTexture=dict(index=1, texCoord=1,
                extensions={"KHR_texture_transform": dict(offset=[.5, 0], scale=[.5, 1])}))}
        doc["buffers"][0]["byteLength"] = len(raw)
    data = json.dumps(doc).encode()
    data += b" " * (-len(data) % 4)
    path.write_bytes(struct.pack("<4sIII4s", b"glTF", 2, 28+len(data)+len(raw), len(data), b"JSON")
                     + data + struct.pack("<I4s", len(raw), b"BIN\0") + raw)


with tempfile.TemporaryDirectory() as tmp:
    dest = Path(tmp)
    os.environ.update(AUTOMODEL_LIBRARY=str(dest / "library"), AUTOMODEL_PACK="Colors")
    call("pack", "create", "Colors")
    objects = []
    for i, strip in enumerate((0, 32, 4)):
        name = f"Panel{strip}"
        path = dest / f"{name}.glb"
        panel(path, strip)
        call("model", "import", path, "--name", name)
        for j, color in enumerate((None, "#00ff00", "#0000ff")):
            obj = dict(model=name, position=[2*j-2, 2-2*i, 0])
            if color:
                obj["colors"] = {"#800000" if strip else "Wood": color}
            objects.append(obj)
    call("scene", "arrange", "--add", json.dumps(objects), "--look", '{"floor":{"show":"none"}}')
    slots = call("scene", "show", "--include", "colors")["colors"]
    assert slots["Panel0"]["Wood"] not in ("#0000ff", "#00ff00"), slots
    for name in ("Panel32", "Panel4"):
        assert slots[name]["#800000"] == "#800000", slots
    assert list(call("scene", "show", "--include", "colors", "--query", "Panel4")["colors"]) == ["Panel4"]
    call("scene", "camera", "--position", "0", "0", "8", "--target", "0", "0", "0",
         "--projection", "orthographic", "--view-height", "6")
    image = call("scene", "capture", "--width", "300", "--height", "300", "--to", dest / "panels.png")
    with Image.open(image["file"]) as im:
        for i in range(3):
            for j in range(3):
                pixel = im.getpixel((50+j*100, 50+i*100))[:3]
                assert pixel[j] > max(pixel[(j+1)%3], pixel[(j+2)%3]) + 40, (i, j, pixel)
    release = call("pack", "release", "--wip", "--no-fbx", "--to", dest / "draft.zip")
    with zipfile.ZipFile(release["file"]) as z:
        assert "LICENSE.txt" not in z.namelist() and "pack edit --license" in release["notes"][0]
        manifest = json.loads(z.read("manifest.json"))
        atlases = {row["path"]: row["extractedFrom"] for row in manifest["files"] if row["kind"] == "atlas"}
        assert set(atlases) == {"Textures/panel-paint.png", "Textures/panel-paint-2.png"}, atlases
        for path, sources in atlases.items():
            with Image.open(io.BytesIO(z.read(path))) as img:
                assert sources == [f"GLB/panel{img.width // 2}.glb"], (path, sources)
        glb = z.read(manifest["scene"]["glb"])
    (dest / "scene.glb").write_bytes(glb)
    n = struct.unpack_from("<I", glb, 12)[0]
    doc = json.loads(glb[20:20+n])
    assert len(doc["meshes"]) == 9 and len(doc["accessors"]) == 13
    for i, m in enumerate(doc["materials"]):
        pbr = m["pbrMetallicRoughness"]
        if i < 3:
            pixel = pbr["baseColorFactor"][:3]
        else:
            img = doc["textures"][pbr["baseColorTexture"]["index"]]["source"]
            view = doc["bufferViews"][doc["images"][img]["bufferView"]]
            pos = 28 + n + view["byteOffset"]
            with Image.open(io.BytesIO(glb[pos:pos+view["byteLength"]])) as im:
                pixel = im.getpixel((1, 31))[:3]
                assert im.getpixel((im.width-1,31))[:3] == (0,128,0)
        assert pixel.index(max(pixel)) == i % 3, (i, pixel)
    if shutil.which("godot"):
        (dest / "project.godot").write_text("config_version=5\n")
        (dest / "read.gd").write_text("""extends SceneTree
var colors = []
func visit(node):
    if node is MeshInstance3D:
        var m = node.mesh.surface_get_material(0)
        var c = m.albedo_color
        if m.albedo_texture:
            c = m.albedo_texture.get_image().get_pixel(1,31)
        colors.append([c.r, c.g, c.b])
    for child in node.get_children():
        visit(child)
func _initialize():
    var doc = GLTFDocument.new()
    var state = GLTFState.new()
    if doc.append_from_file("res://scene.glb",state) != OK:
        quit(1)
        return
    var root = doc.generate_scene(state)
    visit(root)
    root.free()
    print("RESULT ", JSON.stringify(colors))
    quit()
""")
        result = subprocess.check_output(["godot", "--headless", "--path", dest, "--script", "read.gd"],
                                         text=True, timeout=40)
        pixels = json.loads(next(line[7:] for line in result.splitlines() if line.startswith("RESULT ")))
        assert len(pixels) == 9 and all(c.index(max(c)) == i % 3 for i,c in enumerate(pixels)), pixels
        print("Godot loaded all nine instance colors")
    print("Material colors, both palette widths and shared release geometry passed")


    panel(dest / "sheet.glb", 4, optics=True)
    call("model", "import", dest / "sheet.glb", "--name", "Sheet")
    call("scene", "create", "Window")
    layers = [dict(model="Panel0", colors={"Wood": "#0000ff"}, position=[0,0,0]),
              dict(model="Sheet", position=[0,0,.2])]
    call("scene", "arrange", "Window", "--add", json.dumps(layers), "--look", '{"floor":{"show":"none"}}')
    call("scene", "camera", "Window", "--position", "0", "0", "8", "--target", "0", "0", "0",
         "--projection", "orthographic", "--view-height", "2")
    image = call("scene", "capture", "Window", "--width", "200", "--height", "200", "--to", dest / "glass.png")
    with Image.open(image["file"]) as im:
        left, right = (im.getpixel((x, 100))[:3] for x in (45, 155))
        assert left[1] > max(left[0], left[2]) + 40, left
        assert right[2] > max(right[0], right[1]) + 40, right
    print("UV transform, non-indexed mesh and textured transmission passed")

    # A blended panel above the frame casts onto the right of a red wall.
    panel(dest / "veil.glb", 0, blend=True)
    call("model", "import", dest / "veil.glb", "--name", "Veil")
    call("scene", "create", "Shadow")
    layers = [dict(model="Panel0", position=[0,0,0]), dict(model="Veil", position=[0,1.5,1])]
    look = dict(floor=dict(show="none"), sun=dict(azimuth=-35, elevation=50, intensity=3))
    call("scene", "arrange", "Shadow", "--add", json.dumps(layers), "--look", json.dumps(look))
    call("scene", "camera", "Shadow", "--position", "0", "0", "8", "--target", "0", "0", "0",
         "--projection", "orthographic", "--view-height", "2")
    image = call("scene", "capture", "Shadow", "--width", "200", "--height", "200", "--to", dest / "shadow.png")
    with Image.open(image["file"]) as im:
        lit, shaded = (im.getpixel((x, 100))[0] for x in (45, 155))
        assert lit > shaded + 20, (lit, shaded)
    print("Blended geometry casts a shadow on the wall")

    call("scene", "create", "Focus")
    layers = [dict(model="Panel0", position=[-.6, 0, 4], scale=.5),
              dict(model="Panel0", position=[1.2, 0, 0])]
    call("scene", "arrange", "Focus", "--add", json.dumps(layers), "--look", '{"floor":{"show":"none"}}')
    call("scene", "camera", "Focus", "--position", "0", "0", "8", "--target", "0", "0", "0",
         "--projection", "perspective", "--fov", "28")

    def focus_on(label, focus, aperture):
        post = dict(enabled=True, vignette=0, bloomStrength=0, ambientOcclusion=0,
                    depthOfField=True, focusDistance=focus, aperture=aperture, maxBlur=40)
        call("scene", "arrange", "Focus", "--look", json.dumps(dict(post=post)))
        result = call("scene", "capture", "Focus", "--width", "480", "--height", "240",
                      "--to", dest / f"{label}.png")
        with Image.open(result["file"]) as im:
            return im.convert("RGB")

    sharp = focus_on("both", 8, 0)
    for depth in [8, 4]:
        diff = ImageChops.difference(sharp, focus_on(str(depth), depth, .25))
        errors = [sum(ImageStat.Stat(diff.crop((x, 60, x+120, 180))).mean)/3 for x in (104, 256)]
        assert errors[0 if depth == 8 else 1] > 2, errors
        assert errors[1 if depth == 8 else 0] < 1, errors
    print("Only the panel away from the focal plane blurs")

    # Sample just inside red. Linear filtering mixes in green. The two
    # explicit filters each ask for the opposite of the size default.
    call("scene", "create", "Sampling")
    layers = []
    samples = [("Nearest", 258, 64, True), ("Linear", 64, 64, False),
               ("Small", 256, 256, None), ("Wide", 258, 64, None), ("Tall", 64, 257, None)]
    for i, (name, width, height, nearest) in enumerate(samples):
        path = dest / f"{name}.glb"
        panel(path, width // 2, nearest=nearest, edge_height=height)
        call("model", "import", path, "--name", name)
        layers.append(dict(model=name, position=[2*i - 4, 0, 0]))
    call("scene", "arrange", "Sampling", "--add", json.dumps(layers), "--look", '{"floor":{"show":"none"}}')
    call("scene", "camera", "Sampling", "--position", "0", "0", "8", "--target", "0", "0", "0",
         "--projection", "orthographic", "--view-height", "2")
    image = call("scene", "capture", "Sampling", "--width", "1000", "--height", "200", "--to", dest / "dots.png")
    with Image.open(image["file"]) as im:
        for x, (name, *_) in enumerate(samples):
            red, green, _ = im.getpixel((100 + 200*x, 100))[:3]
            if name in ("Nearest", "Small"):
                assert red > green + 40, (name, red, green)
            else:
                assert abs(red - green) < 10, (name, red, green)
    print("Small textures keep sharp edges and explicit filters take priority")
