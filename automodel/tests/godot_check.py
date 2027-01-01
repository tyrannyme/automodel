"""Play exported clips, exchange humanoid animations and isolate cached reports."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
fixtures = Path(__file__).resolve().parents[2] / "fixtures"


def cli(*args):
    result = subprocess.run([exe, *args, "--standalone"], capture_output=True, timeout=90)
    assert result.returncode in (0, 8), (args, result.stdout[:400], result.stderr[:400])
    return json.loads(result.stdout)


def godot_probe(**overrides):
    result = subprocess.run([exe, "doctor", "--json"], env={**os.environ, **overrides},
                            capture_output=True, timeout=30)
    assert result.returncode in (0, 5), result.stderr
    report = json.loads(result.stdout)
    checks = report["checks"]
    required = all(row["ok"] for row in checks if row["name"] != "Godot")
    assert report["ok"] == required and result.returncode == (0 if required else 5), report
    return next(row for row in checks if row["name"] == "Godot")


def reject_old_godot(root, report):
    old = root / "old-godot"
    old.write_text("""#!/bin/sh
echo "$*" >> "$0.calls"
echo 4.6.9.stable
""")
    old.chmod(0o700)
    env = {"AUTOMODEL_GODOT": str(old)}
    previous = report.read_bytes()
    probe = godot_probe(**env)
    assert not probe["ok"] and "4.6.9.stable" in probe["detail"], probe
    assert "4.7" in probe["next"] and "AUTOMODEL_GODOT" in probe["next"], probe
    result = subprocess.run([exe, "pack", "check", "--godot", "--standalone", "--json"],
                            env={**os.environ, **env}, capture_output=True, timeout=30)
    assert result.returncode == 5, (result.stdout[:400], result.stderr[:400])
    error = json.loads(result.stdout)["error"]
    assert error["code"] == "missing" and "4.6.9.stable" in error["message"], error
    assert error["next"] == probe["next"]
    assert old.with_suffix(".calls").read_text().splitlines() == ["--version", "--version"]
    assert report.read_bytes() == previous
    print("An older Godot was probed only for its version and the last report stayed intact.")


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    os.environ.update(AUTOMODEL_LIBRARY=str(root), AUTOMODEL_PACK="Motion")
    absent = godot_probe(AUTOMODEL_GODOT=str(root / "missing"))
    assert not absent["ok"] and "AUTOMODEL_GODOT" in absent["next"], absent
    found = godot_probe()
    assert found["ok"] and found["detail"].startswith("4."), found
    key = cli("pack", "create", "Motion")["id"]
    names = ("hinged-door", "humanoid-adult", "humanoid-chibi", "jointed-critter", "skinned-worm")
    cli("model", "import", *[fixtures / f"{name}.glb" for name in names])
    before = cli("pack", "check", "--godot")["godot"]
    report = Path(before["report"])
    assert before["checked"] == 0 and len(json.loads(report.read_text())["skipped"]) == 5
    manifest = root / "packs" / key / "pack.json"
    pack = json.loads(manifest.read_text())
    for model in pack["models"]:
        model["versions"][0]["ready"] = True
    manifest.write_text(json.dumps(pack))
    assert cli("pack", "check")["godot"]["changedSince"] == 5
    saved = cli("pack", "check", "--godot")["godot"]
    assert saved["checked"] == 5 and Path(saved["report"]) == report
    if os.name == "posix":
        reject_old_godot(root, report)
    check = json.loads(report.read_text())
    assert check["godot"] == found["detail"]
    items = check["items"]
    for item in items:
        assert not item["importErrors"], item
        clips = item["clips"]
        glb = {clip["name"] for clip in clips if not clip.get("fbx")}
        fbx = {clip["name"] for clip in clips if clip.get("fbx")}
        assert glb and fbx == glb, item
    for target, source in [(1, 2), (2, 1)]:
        assert items[target]["shared"]["from"] == items[source]["id"]
        assert items[target]["shared"]["clips"]
    cli("pack", "create", "Other")
    assert "godot" not in cli("pack", "check", "Other")
    assert cli("pack", "check", "Motion")["godot"] == saved
    cli("pack", "delete", "Motion", "--confirm", "Motion")
    assert not report.exists()
    print("Godot measured five animated models and both file formats. Cache isolation and deletion passed.")
