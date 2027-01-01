"""Read old marks and answer them using both meanings of --text."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).resolve().parents[2] / "fixtures/format-2"


def run(*args):
    return subprocess.check_output([exe, *args], encoding="utf-8", timeout=10)


with tempfile.TemporaryDirectory() as tmp:
    library = Path(tmp, "library")
    shutil.copytree(fixture, library)
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTOMODEL_PACK="Every field")
    marks = next((library / "packs").glob("00000001-*/remarks"))
    scene = next(marks.glob("*001.json"))
    model = next(marks.glob("*002.json"))
    data = json.loads(model.read_bytes())
    data["view"]["version"] = "00000001-0002-4000-8000-000000000001"
    model.write_text(json.dumps(data))
    data = json.loads(scene.read_bytes())
    data["marks"][0]["pointsAt"][0]["parts"].append("Missing hinge")
    scene.write_text(json.dumps(data))

    changed = json.loads(run("remark", "wait", "--wait", "1"))["remark"]
    assert changed["id"] == model.stem and "Thicker planks." in changed["changed"][0], changed
    scene_change = json.loads(run("remark", "show", scene.stem))["remark"]["changed"]
    assert len(scene_change) == 1 and "Missing hinge" in scene_change[0], scene_change
    assert "changed" not in json.loads(model.read_bytes()) and "changed" not in json.loads(scene.read_bytes())

    answer = ["remark", "answer", model.stem]
    assert "state answered" in run(*answer, "First answer", "--text")
    assert json.loads(run(*answer, "--text", "Second answer", "--json"))["state"] == "answered"
    assert "state done" in run(*answer, "--text=--literal", "--text", "--done")
    saved = json.loads(model.read_bytes())
    assert [a["text"] for a in saved["answers"]] == ["First answer", "Second answer", "--literal"]
    assert "text Grain" in run("pack", "note", "Wood", "Grain", "--text")
    assert json.loads(run("pack", "note", "Metal", "--text=Brushed"))["text"] == "Brushed"
    env = os.environ.copy()
    env.pop("AUTOMODEL_PACK")
    missing = subprocess.run([exe, "pack", "note", "Glass", "--text"], capture_output=True, env=env, timeout=5)
    assert missing.returncode == 2 and not missing.stdout
    assert b"--pack NAME" in missing.stderr and b"--text=WORDS" in missing.stderr
    print("Remark changes, positional answers, explicit text fields and indented output passed")
