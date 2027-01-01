"""Measure the public lantern with alternate embedded images. No files from a live library."""
import base64
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
source = (Path(__file__).resolve().parents[2] / "fixtures/lantern.glb").read_bytes()
# Flat blue 8 by 8 images, so this check needs no image libraries on either system.
jpeg = base64.b64decode(
    "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcp"
    "LDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIy"
    "MjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAA"
    "AAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCmAQJ8/9k=")
webp = base64.b64decode("UklGRjoAAABXRUJQVlA4IC4AAADQAQCdASoIAAgAAUAmJaACdLoB+AADsAD+5Yc/+N3bmXa3P/t2f12f12f9XAAA")


def variant(fmt, pixels, inline=False):
    end = 20 + struct.unpack_from("<I", source, 12)[0]
    doc = json.loads(source[20:end])
    img = doc["images"][0]
    img.update(name="Shade", mimeType="image/" + fmt)
    view = doc["bufferViews"][img["bufferView"]]
    raw = source[end + 8:end + 8 + view["byteOffset"]] + pixels
    view["byteLength"] = len(pixels)
    doc["buffers"][0]["byteLength"] = len(raw)
    if inline:
        img.pop("bufferView")
        img["uri"] = f"data:image/{fmt};base64," + base64.b64encode(pixels).decode()
        img.pop("mimeType")
    if fmt == "webp":
        doc["extensionsUsed"].append("EXT_texture_webp")
        doc["extensionsRequired"] = ["EXT_texture_webp"]
        tex = doc["textures"][0]
        tex["extensions"] = {"EXT_texture_webp": {"source": tex.pop("source")}}
    data = json.dumps(doc).encode()
    data += b" " * (-len(data) % 4)
    raw += bytes(-len(raw) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28 + len(data) + len(raw), len(data), b"JSON") +
            data + struct.pack("<I4s", len(raw), b"BIN\0") + raw)


def pictures(blob):
    end = 20 + struct.unpack_from("<I", blob, 12)[0]
    doc = json.loads(blob[20:end])
    assert {n["mesh"] for n in doc["nodes"] if "mesh" in n} == set(range(len(doc["meshes"])))
    images = []
    for img in doc["images"]:
        if "uri" in img:
            mime, content = img["uri"].split(";base64,")
            images.append((mime[5:], base64.b64decode(content)))
            continue
        view = doc["bufferViews"][img["bufferView"]]
        pos = end + 8 + view.get("byteOffset", 0)
        images.append((img["mimeType"], blob[pos:pos + view["byteLength"]]))
    return images



def call(*args):
    result = subprocess.run([exe, *args], timeout=45, capture_output=True)
    assert result.returncode in (0, 8), (args, result.stdout[:500], result.stderr[:250])
    return json.loads(result.stdout)


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    library = folder / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTOMODEL_PACK="Lighting")
    pack = call("pack", "create", "Lighting")
    for name, data in [("Original", source), ("Photo", variant("jpeg", jpeg)), ("Glass", variant("webp", webp)),
                       ("Inline", variant("jpeg", jpeg, True))]:
        file = folder / (name + ".glb")
        file.write_bytes(data)
        model = call("model", "import", file)["items"][0]
        assert model["checks"]["status"] == "pass", model["checks"]
        stored = next((library / "packs" / pack["id"] / "models" / model["id"]).glob("*.glb"))
        call("model", "edit", name, "--acceptance", '{"size":{"height":40},"requiredParts":["Cap"]}')
        report = call("model", "inspect", name)["checks"]
        assert report["status"] == "fail", report
        assert any("height" in e for e in report["errors"]) and "Missing part Cap" in report["errors"], report
        call("model", "query", name, "--code", 'import model from "model"; console.log(Object.keys(model))')
        code = ('import model from "model"; import {moving} from "flesh"; '
                'const parts = Object.fromEntries(Object.entries(model).map(([n,s]) => [n,s.up(0.1)])); '
                'export default moving(model,{parts});')
        call("model", "refine", name, "--code", code, "--no-preview")
        result = next(path for path in stored.parent.glob("*.glb") if path != stored).read_bytes()

        assert pictures(result) == pictures(data), name
        assert stored.read_bytes() == data
    print("PNG, JPEG and WebP measurements, queries, refinements and original texture bytes passed")
    bad = folder / "Unreadable.glb"
    bad.write_bytes(variant("jpeg", b"no"))
    checks = call("model", "import", bad)["items"][0]["checks"]
    assert checks["status"] == "unavailable" and "Shade" in checks["reason"], checks
    cut = folder / "Cut.glb"
    cut.write_bytes(variant("jpeg", jpeg[:18]))
    checks = call("model", "import", cut)["items"][0]["checks"]
    assert checks["status"] == "fail" and "/images/0" in str(checks["errors"]), checks
    print("Undecodable image named and original validator error retained")
