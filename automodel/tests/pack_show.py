"""Run the pack overview against a generated library on both client paths."""
import json
import os
from pathlib import Path
import shlex
import shutil
from statistics import median
import subprocess
import sys
import tempfile
from time import perf_counter
from uuid import uuid4

exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).resolve().parents[2] / "fixtures/format-2"
pack = "Every field"


def units(data):
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return len(encoded.encode("utf-16-le")) // 2


def cli(*args):
    reply = subprocess.run([exe, *args, "--json", "--standalone"], capture_output=True, timeout=15)
    assert reply.returncode == 0, (args, reply.stdout[:300], reply.stderr[:300])
    return json.loads(reply.stdout)


def rpc(*inputs):
    requests = [dict(jsonrpc="2.0", id=i, method="tools/call",
                     params=dict(name="pack_show", arguments=dict(pack=pack, **args)))
                for i, args in enumerate(inputs, 1)]
    payload = "".join(json.dumps(req) + "\n" for req in requests)
    reply = subprocess.run([exe, "mcp"], input=payload, capture_output=True, encoding="utf-8", timeout=15)
    assert reply.returncode == 0, reply.stderr
    return [json.loads(json.loads(line)["result"]["content"][0]["text"])
            for line in reply.stdout.splitlines()]


def grow(p, key, count, **fields):
    items = p[key]
    for i in range(len(items), count):
        items.append(dict(items[0], id=str(uuid4()), name=f"Sample {i}", **fields))


def continued(page):
    return cli(*shlex.split(page["next"])[1:])["items"][0]["id"]


with tempfile.TemporaryDirectory() as root:
    os.environ["AUTOMODEL_LIBRARY"] = root
    shutil.copytree(fixture, root, dirs_exist_ok=True)
    path = next(Path(root, "packs").glob("00000001-*/pack.json"))
    p = json.loads(path.read_text())
    p["style"] = "🌲é" * 2200
    p["release"]["license"] = "é" * 2500
    p["release"]["notes"] = "🌲" * 241
    p["checkpoint"]["next"] = ["Keep this direction exactly."]
    for i in range(3, 350):
        p["models"].append(dict(id=str(uuid4()), name=f"Sample {i}", brief="Wooden frame.",
                                tags=[], versions=[], reviews=[]))
    for i in range(1, 24):
        p["notes"].append(dict(p["notes"][0], id=str(uuid4()), title=f"Joinery {i}"))
    for key in ["references", "documents"]:
        grow(p, key, 80, note="Look at the surface. " * 20)
    grow(p, "captures", 100)
    ids = []
    for i in range(50):
        rid = str(uuid4())
        ids.append(rid)
        remark = dict(id=rid, createdAt=f"2026-02-01T00:00:{i:02d}.000Z", state="waiting",
                      text="🌲" * 510, answers=[], picks=[], marks=[])
        remark["updatedAt"] = remark["createdAt"]
        (path.parent / "remarks" / f"{rid}.json").write_text(json.dumps(remark, ensure_ascii=False))
    path.write_text(json.dumps(p, ensure_ascii=False))
    times = []
    for _ in range(5):
        start = perf_counter()
        out = cli("pack", "show", pack)
        times.append((perf_counter() - start) * 1000)
    assert len(out["notes"]) == 24 and all(set(n) == {"id", "title"} for n in out["notes"])
    assert out["style"] == p["style"][:4000] and "--full-style" in out["next"]
    assert out["checkpoint"] == p["checkpoint"]
    assert out["release"]["notes"] == "🌲" * 240 and out["release"]["license"] == "é" * 240
    assert out["packRemarks"]["total"] == 50 and out["packRemarks"]["items"][0]["text"] == "🌲" * 500
    assert out["models"]["total"] == 350 and len(out["models"]["items"]) == 40
    assert all(row["status"] != "ready" and "changed" not in row for row in out["models"]["items"])
    assert continued(out["models"]) == p["models"][0]["id"]
    size = units(out)
    print(f"350 models, 24 notes, 160 references and documents, 50 pack remarks: {size} units, "
          f"{median(times):.1f} ms median of five standalone calls")
    assert size <= 60000
    for key in ["references", "documents", "captures"]:
        assert continued(out[key]) == p[key][len(out[key]["items"])]["id"], key
    assert continued(out["packRemarks"]) == ids[len(out["packRemarks"]["items"])]
    first, full = rpc({}, {"fullStyle": True, "query": "Joinery 23"})
    assert full["style"] == p["style"] and "next" not in full
    assert full["notes"] == [out["notes"][-1]] and full["models"]["total"] == 0
    assert first["checkpoint"] == p["checkpoint"]
    assert first["release"]["next"].startswith("pack_check ") and first["next"].startswith("pack_show ")
    assert first["models"]["next"].startswith("model_list ") and "from:" not in first["models"]["next"]
    assert first["packRemarks"]["next"].startswith("remark_list ")
    assert first["documents"]["next"].startswith("reference_list ")
    assert "from: " + str(len(p["references"]) + len(first["documents"]["items"])) in first["documents"]["next"]

    # Leave enough room for some pages, including the first reference.
    p["modules"] = [dict(p["modules"][0], name=f"part_{i:042d}") for i in range(256)]
    path.write_text(json.dumps(p, ensure_ascii=False))
    large = cli("pack", "show", pack)
    assert 58000 < units(large) <= 60000 and "more" not in large, units(large)
    assert len(large["modules"]) == 256 and large["references"]["items"]
    for key in ["references", "documents", "captures"]:
        assert continued(large[key]) == p[key][len(large[key]["items"])]["id"], key

    # Even empty pages won't make room for every palette, module and sky.
    p["palettes"] = [dict(id=str(uuid4()), name=f"Foliage {i}", colors=[
        dict(name=f"Green {j:054d}", color=f"#{j:06x}") for j in range(32)
    ]) for i in range(16)]
    p["checkpoint"]["objective"] = "Detail " * 160
    p["checkpoint"]["completed"] = ["Done " * 230] * 12
    grow(p, "skies", 100)
    path.write_text(json.dumps(p, ensure_ascii=False))
    start = perf_counter()
    huge = cli("pack", "show", pack)
    elapsed = (perf_counter() - start) * 1000
    print(f"16 full palettes, 256 modules, 100 skies: {units(huge)} units, {elapsed:.1f} ms")
    assert units(huge) <= 60000
    assert huge["checkpoint"] == p["checkpoint"] and huge["notes"] == out["notes"]
    for key in ["models", "scenes", "captures", "references", "documents", "packRemarks"]:
        assert not huge[key]["items"] and huge[key]["next"]
    for key in ["modules", "skies", "effectSets"]:
        assert huge["more"][key] == len(p[key]) and not huge[key]
    kept = len(huge["palettes"])
    assert 0 < kept < 16 and huge["more"]["palettes"] == 16 - kept
    assert units(huge) + units(p["palettes"][kept]) > 60000
    assert cli("pack", "show", pack, "--query", "Foliage 15")["palettes"] == [p["palettes"][-1]]
