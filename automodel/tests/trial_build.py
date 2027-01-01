"""Unsaved trials produce the usual previews without touching model history."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).resolve().parents[2] / "fixtures/format-2"
box = 'import {box} from "flesh"; export default {Body: box(1, 1, 1).stand()}'


def cli(*args):
    r = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=60)
    data = json.loads(r.stdout)
    assert "error" not in data, data.get("error")
    return data


def unchanged():
    return {p.relative_to(folder): p.read_bytes() for p in folder.rglob("*") if p.is_file()}


with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp, "lib")
    shutil.copytree(fixture, folder)
    os.environ.update(AUTOMODEL_LIBRARY=str(folder), AUTOMODEL_PACK="Every field",
                      AUTO_PROJECTS_FILE=str(Path(tmp, "projects.json")))
    folder = folder / "packs"
    names = ["High", "Low"]
    cli("model", "plan", "--models", json.dumps([dict(name=x) for x in names]))
    files = unchanged()
    trial = cli("model", "build", names[0], "--code", box, "--no-save", "--world")
    assert len(trial["images"]) == 2 and "world" in trial["items"][0], trial.keys()
    assert unchanged() == files
    for flags in ([], ["--standalone"]):
        result = cli("model", "build", "--models", json.dumps([dict(model=x, code=box) for x in names]),
                     "--no-save", *flags)
        assert len(result["images"]) == 1 and len(result["sheets"]) == 1
        assert all(not set(item).intersection({"status", "version", "_tile"}) for item in result["items"])
        assert unchanged() == files
    cli("model", "build", names[1], "--code", box, "--no-preview")
    files = unchanged()
    assert "export default" in cli("model", "query", names[1], "--code",
                                    '/* export default */ console.log("export default")')["printed"]
    args = dict(pack="Every field", models=[dict(model=names[1], code=box)], save=False, preview=False)
    request = dict(jsonrpc="2.0", id=1, method="tools/call", params=dict(name="model_refine", arguments=args))
    reply = subprocess.check_output([exe, "mcp"], input=(json.dumps(request) + "\n").encode(), timeout=60)
    report = json.loads(json.loads(reply)["result"]["content"][0]["text"])
    assert report["built"] == 1 and "version" not in report["items"][0]
    assert unchanged() == files
    print("No pack file changed through world, sheet, standalone and MCP trials.")
