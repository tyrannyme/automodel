"""Exercise the advice and files a caller actually receives."""
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()


def call(*args, error=False):
    run = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=120)
    out = json.loads(run.stdout)
    assert ("error" in out) == error, (args, run.returncode, str(out)[:400])
    return out


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    os.environ.update(AUTOMODEL_LIBRARY=str(root / "library"), AUTOMODEL_PACK="Market")
    with subprocess.Popen([exe, "guide", "flesh"], stdout=subprocess.PIPE, stderr=subprocess.PIPE) as proc:
        assert proc.stdout.readline()
        proc.stdout.close()
        assert proc.wait(timeout=10) == 0 and not proc.stderr.read()

    call("pack", "create", "Market", "--license", "CC0-1.0")
    call("model", "plan", "--models", json.dumps([dict(name="Street lamp"), dict(name="Post")]))
    for bad in ("", "2"):
        script = 'import { drum } from "flesh"; export default { Lamp: drum(.12,.28,6).stand().up(2.42).color("#ffdf9a").glow(' + bad + ') }'
        msg = call("model", "build", "Street lamp", "--code", script, error=True)["error"]["message"]
        assert '.glow("#ffdf9a", 2)' in msg, msg

    for name in ("Street lamp", "Post"):
        script = 'import { box } from "flesh"; export default { Glass: box(.33, .45, .77).stand().right(.0225).glass() }'
        result = call("model", "build", name, "--code", script, "--images", root)
        assert Path(result["images"][0]).name == name.lower().replace(" ", "-") + ".png"
        item = result["items"][0]
        assert item["geometry"]["bounds"]["size"] == [.33, .45, .77], item
        assert any("0.0225 m" in note for note in item["checks"]["notes"]), item
    assert (root / "street-lamp.png").read_bytes().startswith(b"\x89PNG")
    issue = next(i for i in call("pack", "check")["blockers"] if "review start" in i["fix"])
    del os.environ["AUTOMODEL_PACK"]
    review = call(*shlex.split(issue["fix"])[1:])
    assert {m["name"] for m in review["items"]} == {"Street lamp", "Post"}, review

    os.environ["AUTOMODEL_PACK"] = "Market"
    lamp = dict(name="Bulb", type="point", color="#ffcc88", position=[1, .4, 2], intensity=12, distance=5)
    place = dict(model="Street lamp", position=[1, 0, 2], rotation=[0, 45, 0], scale=2)
    result = call("scene", "arrange", "--add", json.dumps([place]), "--lights", json.dumps([lamp]))
    assert "Glass" in result["notes"][0], result
    # Inside the rotated bounding box but outside the actual glass.
    lamp["position"] = [1.6, .4, 2.6]
    assert not call("scene", "arrange", "--lights", json.dumps([lamp])).get("notes")
    bounds = call("scene", "show", "Scene")["bounds"]
    assert all(v == round(v, 4) for side in bounds.values() for v in side), bounds
    print("Closed pipe, shape advice, filenames, measurements, review command and enclosed lights passed")
