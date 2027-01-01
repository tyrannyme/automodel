"""The preflight must not write. Only progress goes to stderr."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile


def files(root):
    return {p.relative_to(root): hashlib.sha256(p.read_bytes()).digest()
            for p in root.rglob("*") if p.is_file()}


def size(library):
    """What comes along: the packs and the backups of deleted ones."""
    parts = [*(library / "packs").rglob("*"), *(library / "deleted-packs").glob("*.zip")]
    return sum(p.stat().st_size for p in parts if p.is_file())


exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).resolve().parents[2] / "fixtures/format/packs-data"
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    old = root / "old"
    shutil.copytree(fixture, old)
    # A broken manifest and a folder with a mismatched ID each count once.
    folders = [old / "packs" / ("01000000-0000-4000-8000-00000000000" + n) for n in ("1", "2")]
    for folder in folders:
        folder.mkdir()
    (folders[0] / "pack.json").write_text("{")
    shutil.copyfile(next(fixture.glob("packs/*/pack.json")), folders[1] / "pack.json")
    original = files(old)
    target = root / "new parent" / "library"
    cmd = [exe, "library", "convert", old, "--to", target]
    planned = subprocess.run([*cmd, "--plan"], capture_output=True, check=True)
    estimate = json.loads(planned.stdout)
    assert not planned.stderr and list(root.iterdir()) == [old]
    assert Path(estimate["library"]) == target and estimate["packs"] == 4, estimate
    assert estimate["bytes"] == size(old)
    assert estimate["freeBytes"] > 0 and original == files(old)
    partial = Path(str(target) + ".partial")
    partial.mkdir(parents=True)
    keep = partial / "notes"
    keep.write_text("unrelated")
    for args in [["--plan"], []]:
        refused = subprocess.run([*cmd, *args], capture_output=True, timeout=15)
        assert refused.returncode and b"Unrelated folder" in refused.stdout, refused
        assert list(partial.iterdir()) == [keep] and keep.read_text() == "unrelated"
    keep.unlink()
    partial.rmdir()
    run = subprocess.run([*cmd, "--progress"], capture_output=True, timeout=60)
    assert run.returncode == 8, (run.stdout[:300], run.stderr[:300])
    ticks = [json.loads(line) for line in run.stderr.splitlines()]
    assert [t["done"] for t in ticks] == [2, 3, 4], ticks
    assert all(t["total"] == 4 and t["name"] for t in ticks[:-1])
    assert ticks[-1] == dict(done=4, total=4, failed=2)
    assert [t["failed"] for t in ticks] == [2, 2, 2], ticks
    report = json.loads(run.stdout)
    assert report["packs"] == 2 and {p["id"] for p in report["failed"]} == {p.name for p in folders}
    # The plan knows whether the files were shared, without having tried it in sight.
    if sys.platform == "linux":
        probe = subprocess.run(["cp", "--reflink=always", next(old.glob("packs/*/pack.json")), root / "probe"], capture_output=True)
        (root / "probe").unlink(missing_ok=True)
        assert estimate.get("shares", False) == (probe.returncode == 0), estimate
    before = files(target)
    plan = json.loads(subprocess.check_output([*cmd, "--plan"]))
    assert plan["packs"] == 2 and plan["already"] == 2, plan
    assert original == files(old) and before == files(target)
    print("Read-only plan, nested destination, three progress records and two reported failures passed")

# Only the library folder moved. Profile and settings still live beside the link.
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    old = root / "moved" / "library"
    shutil.copytree(fixture, old)
    for name in ("profile.json", "settings.json"):
        shutil.copyfile(fixture.parent / name, root / name)
    link = root / "packs-data"
    if os.name == "nt":
        subprocess.run(["cmd.exe", "/c", "mklink", "/J", link, old], check=True, capture_output=True)
    else:
        link.symlink_to(old.relative_to(root), target_is_directory=True)
    target = root / "new"
    staged = root / "new.partial"
    original = files(old)
    cmd = [exe, "library", "convert", link, "--to", target]
    plan = json.loads(subprocess.check_output([*cmd, "--plan"]))
    assert plan["packs"] == 2 and plan["bytes"] == size(old)
    assert not target.exists() and not staged.exists()
    nested = [*cmd[:-1], old / "inside", "--plan"]
    assert subprocess.run(nested, capture_output=True).returncode == 2

    # No reader survives on the window side of the pipe.
    reader, writer = os.pipe()
    os.close(reader)
    with os.fdopen(writer, "wb") as pipe:
        run = subprocess.run([*cmd, "--progress"], stdout=subprocess.PIPE, stderr=pipe, timeout=15)
    assert run.returncode == 1 and json.loads(run.stdout)["error"]["code"] == "failed", run
    assert not target.exists() and not list((staged / "packs").iterdir())
    subprocess.run([exe, "pack", "list", "--standalone", "--library", target],
                   check=True, capture_output=True, timeout=15)
    assert not staged.exists()
    report = json.loads(subprocess.check_output(cmd, timeout=30))
    assert report["packs"] == 2 and files(old) == original
    settings = json.loads((target / "settings.json").read_bytes())
    assert settings["profile"]["name"] == "A studio" and settings["review"]["by"] == "agent"
    print("Linked library, disconnected progress reader, cleanup and retry passed")
