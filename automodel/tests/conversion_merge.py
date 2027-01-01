"""Import into a live library, then kill a second import during publication."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).resolve().parents[2] / "fixtures/format"


def call(*args):
    return json.loads(subprocess.check_output([exe, *args, "--json"], timeout=90))


def listing():
    params = dict(name="pack_list", arguments={})
    mcp.stdin.write(json.dumps(dict(jsonrpc="2.0", id=1, method="tools/call", params=params)) + "\n")
    mcp.stdin.flush()
    return json.loads(json.loads(mcp.stdout.readline())["result"]["content"][0]["text"])


with tempfile.TemporaryDirectory() as tmp:
    target = Path(tmp, "library")
    old = Path(tmp, "old", "packs-data")
    shutil.copytree(fixture, old.parent)
    os.environ["AUTOMODEL_LIBRARY"] = str(target)
    args = ["library", "convert", old]
    call("pack", "create", "An older pack")
    call("pack", "create", "An older pack (2)")
    settings = target / "settings.json"
    settings.write_text('{"review":{"by":"person"}}')
    (old.parent / "settings.json").write_text("{")
    deleted = target / "deleted"
    deleted.mkdir()
    (deleted / "keep.zip").write_bytes(b"mine")
    archives = old / "deleted-packs"
    archives.mkdir()
    for file in ("keep.zip", "add.zip"):
        (archives / file).write_bytes(b"old")
    with subprocess.Popen([exe, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf8") as mcp:
        try:
            assert listing()["total"] == 2
            pid = call("status")["pid"]
            assert call(*args, "--plan")["packs"] == 2 and call("status")["pid"] == pid
            result = call(*args)
            assert "An older pack (3)" in result["leftOut"][0]["leftOut"][0], result
            assert listing()["total"] == 4 and call("status")["pid"] != pid
        finally:
            mcp.stdin.close()
            assert mcp.wait(timeout=10) == 0
    assert (deleted / "keep.zip").read_bytes() == b"mine"
    assert (deleted / "add.zip").read_bytes() == b"old"
    assert settings.read_text() == '{"review":{"by":"person"}}'
    existing = next((old / "packs").glob("00000002-*"))
    (existing / "pack.json").write_text("{")
    more = call(*args)
    assert more["failed"] == [] and more["packs"] == 0
    assert dict(id=existing.name, name="An older pack (3)") in more["already"]
    print("The live client reconnected. Current names, settings and deleted archives survived.")

    # A few hundred small packs leave time to observe the first rename.
    stamp = "2026-01-02T03:00:00.000Z"
    ids = [f"11000000-0000-4000-8000-{i:012d}" for i in range(240)]
    for key in ids:
        folder = old / "packs" / key
        folder.mkdir()
        manifest = dict(schemaVersion=1, id=key, name=key, createdAt=stamp, updatedAt=stamp,
                        styleNotes="", models=[], scenes=[], references=[], captures=[])
        (folder / "pack.json").write_text(json.dumps(manifest))
    with subprocess.Popen([exe, *args], stdout=subprocess.PIPE) as proc:
        try:
            deadline = time.monotonic() + 30
            while not any((target / "packs").glob("11000000-*")):
                assert time.monotonic() < deadline, "Timed out waiting for the first published pack"
                assert proc.poll() is None, proc.stdout.read(200)
                time.sleep(.0002)
        finally:
            if proc.poll() is None:
                proc.kill()
            proc.wait(timeout=10)
    whole = list((target / "packs").glob("11000000-*"))
    assert 0 < len(whole) < len(ids), len(whole)
    for folder in whole:
        assert json.loads((folder / "pack.json").read_bytes())["name"] == folder.name
    result = call(*args)
    assert result["packs"] + len(whole) == len(ids) and len(result["already"]) == len(whole)+2
    assert not result["failed"] and not target.with_suffix(".partial").exists()
    assert call("pack", "list")["total"] == len(ids)+4
    print(f"Killed during publication with {len(whole)} complete. Retry added {result['packs']} whole packs.")
