"""Only an interrupted conversion of this exact library can be reclaimed."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
fixtures = Path(__file__).resolve().parents[2] / "fixtures/format/packs-data"


def start(root):
    subprocess.run([exe, "pack", "list", "--standalone", "--library", root],
                   capture_output=True, check=True, timeout=15)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    old, new = root / "old", root / "new"
    stage = root / "new.partial"
    shutil.copytree(fixtures, old)
    # Give the writer real work after it holds the staging lock.
    deleted = old / "deleted-packs"
    deleted.mkdir(exist_ok=True)
    for i in range(800):
        (deleted / f"{i}.zip").write_bytes(bytes(8192))
    proc = subprocess.Popen([exe, "library", "convert", old, "--to", new], stdout=subprocess.PIPE)
    try:
        for _ in range(10000):
            if (stage / "packs").is_dir():
                break
            assert proc.poll() is None
            time.sleep(.001)
        marker = (stage / ".converting").read_bytes()
        start(new)
        assert proc.poll() is None and (stage / ".converting").read_bytes() == marker
    finally:
        if proc.poll() is None:
            proc.kill()
        proc.wait(timeout=10)
    copy = root / "different.partial"
    shutil.copytree(stage, copy)
    start(root / "different")
    assert (copy / ".converting").read_bytes() == marker
    note = stage / "unrelated"
    note.write_text("keep")
    start(new)
    assert note.read_text() == "keep"
    note.unlink()
    nested = stage / "work/sorting/other.blood-tmp-note"
    nested.parent.mkdir(parents=True)
    nested.write_text("keep")
    start(new)
    assert nested.read_text() == "keep"
    nested.unlink()
    (nested.parent / "history").write_text("[]")
    start(new)
    assert not stage.exists() and (new / "library.json").exists()
    # Also resume a cleanup killed after claiming the marker on Windows.
    shutil.copytree(copy, stage)
    (stage / ".converting").rename(stage / ".discarding")
    start(new)
    assert not stage.exists() and not any((new / "packs").iterdir())
    assert (old / "packs").is_dir() and len(list(deleted.glob("*.zip"))) >= 800
    print("Live conversion retained, interrupted conversion reclaimed, unrelated folders preserved")
