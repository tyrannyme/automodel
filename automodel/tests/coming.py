"""Bring packs in the background, including edits during staging and a restart."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
from uuid import uuid4

from window_client import Window, exe

fixture = Path(__file__).parents[2] / "fixtures/format/packs-data"


def close(w):
    w.line.close()
    assert w.engine.wait(timeout=10) == 0


def finished(w):
    until = time.monotonic() + 45
    while time.monotonic() < until:
        result = w.ok("window_convert")
        if "report" in result:
            return result["report"]
        assert "old library" not in result["coming"].get("waits", "") or time.monotonic() < until - 39, result
        time.sleep(.02)
    raise AssertionError(result)


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    root, old = base / "new", base / "old"
    os.environ.update(AUTO_PROJECTS_FILE=str(base / "projects.json"))
    shutil.copytree(fixture, old)
    template = next((old / "packs").glob("00000002-*"))
    ids = []
    for n in range(24):
        key = str(uuid4())
        ids.append(key)
        path = old / "packs" / key
        shutil.copytree(template, path)
        manifest = path / "pack.json"
        p = json.loads(manifest.read_bytes())
        p.update(id=key, name=f"Garden - Item {n}", createdAt=f"2026-01-01T03:00:{n:02d}.000Z")
        manifest.write_text(json.dumps(p))
    w = Window(root)
    start = {"from": str(old)}
    try:
        previous = root / "converted.json"
        previous.write_text(json.dumps({"from": 1, "packs": [], "failed": [], "report": {"packs": 42}}))
        reply = w.ok("window_convert", **start)
        assert not previous.exists()
        # The window stays quiet about packs that share the disk with the old ones.
        shared = subprocess.run(["cp", "--reflink=always", template / "pack.json", base / "probe"], capture_output=True).returncode == 0 if sys.platform == "linux" else reply["coming"].get("shares", False)
        assert reply["coming"] == dict(left=26, failed=0, **({"shares": True} if shared else {})), reply
        assert w.ok("window_convert", **start)["sort"] == reply["sort"]
        assert w.error("window_convert", **{"from": str(base / "other")}) == "conflict"
        listing = w.ok("window_packs")["items"]
        assert len(listing) == 26
        pending = [row for row in listing if row.get("coming")]
        assert pending and all(Path(row["window"]["path"]).is_file() for row in pending)
        assert w.ok("window_call", name="pack_unsort", input=dict(sort=reply["sort"]))["changed"] == 24
        chosen = next(item for item in reversed(pending) if item["id"] in ids)
        key = chosen["id"]
        move = dict(packs=[key], project="Trees", newProject=True)
        assert w.ok("window_call", name="pack_sort", input=move)["changed"] == 1
        at = w.ok("window_watch")["at"]
        assert w.ok("window_pack", pack=key, wait=False) == {"coming": True}
        until = time.monotonic() + 15
        while key not in w.ok("window_watch", since=at).get("packs", []):
            assert time.monotonic() < until
            time.sleep(.01)
        pack = w.ok("window_pack", pack=key, wait=False)
        assert pack["pack"]["project"]
        watch = w.ok("window_watch", since=at)
        assert key in watch["packs"] and watch["coming"]["left"] > 0, watch
        assert w.ok("window_pack", pack=key)["pack"] == pack["pack"]
        w.engine.kill()
        w.engine.wait(timeout=8)
        w.line.close()
    finally:
        if w.engine.poll() is None:
            close(w)
    # Reproduce a stop after the directory rename and before the plan update.
    pending = root / "coming.json"
    overlap = json.loads(pending.read_bytes())
    if not any(row["id"] == key for row in overlap["packs"]):
        overlap["packs"].append({"id": key})
        overlap["report"]["packs"] -= 1
        pending.write_text(json.dumps(overlap))
    orphan = root / "work/import" / str(uuid4())
    orphan.mkdir(parents=True)
    (orphan / "partial").write_text("unfinished")
    moved = base / "detached"
    old.rename(moved)
    w = Window(root)
    try:
        assert w.ok("window_watch")["coming"]["waits"]
        assert w.ok("window_pack", pack=key)["pack"] == pack["pack"]
        plan = json.loads((root / "coming.json").read_bytes())
        assert not orphan.exists() and all(row["id"] != key for row in plan["packs"])
        missing, edited = [row["id"] for row in plan["packs"][-2:]]
        shutil.rmtree(moved / "packs" / missing)
        source = moved / "packs" / edited / "pack.json"
        p = json.loads(source.read_bytes())
        p["name"] = "Renamed before arrival"
        source.write_text(json.dumps(p))
        moved.rename(old)
        report = finished(w)
        assert report["packs"] == 25 and len(report["failed"]) == 1, report
        assert report["failed"][0]["id"] == missing
        failure = w.ask("window_pack", pack=missing, wait=False)["error"]
        assert failure["message"] == report["failed"][0]["problem"]
        assert w.ok("window_pack", pack=edited)["pack"]["name"] == p["name"]
        assert w.ok("window_watch")["coming"] == dict(left=0, failed=1)
        assert w.ok("window_packs")["damaged"][0]["id"] == missing
        previous = (root / "converted.json").read_bytes()
        assert w.ok("window_convert", **start)["report"] == report
        assert (root / "converted.json").read_bytes() == previous
        assert not (root / "coming.json").exists()
    finally:
        close(w)
    # The report is durable but removing the empty plan was interrupted.
    plan["packs"] = []
    pending.write_text(json.dumps(plan))
    old.rename(moved)
    # The command can be the first client after this same interruption.
    copy = base / "other"
    shutil.copytree(root, copy)
    result = subprocess.run([exe, "library", "convert", old, "--to", copy, "--json"],
                            capture_output=True, timeout=20)
    assert result.returncode == 8, result
    answer = json.loads(result.stdout)
    assert answer.pop("bytes") == 0 and Path(answer.pop("library")) == copy
    assert answer == report, answer
    assert not (copy / "coming.json").exists()
    assert "report" not in json.loads((copy / "converted.json").read_bytes())
    w = Window(root)
    try:
        assert not pending.exists()
        assert w.ok("window_convert")["report"] == report
        assert w.ok("window_convert", seen=True) == {}
        assert w.ok("window_convert") == {}
    finally:
        close(w)
    print("Opening, undo, sort, kill, reconnect, changed and missing packs and report passed.")


# Limit just the isolated engine and its children. The plan fits, but a worker
# cannot finish its manifest. Lifting the limit must resume the same plan.
if sys.platform == "linux":
    import resource

    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        root, old = base / "new", base / "old"
        os.environ.update(AUTO_PROJECTS_FILE=str(base / "projects.json"))
        shutil.copytree(fixture, old)
        original = {p: p.read_bytes() for p in old.rglob("*") if p.is_file()}
        w = Window(root)
        try:
            pid = w.engine.pid
            limits = resource.prlimit(pid, resource.RLIMIT_FSIZE)
            resource.prlimit(pid, resource.RLIMIT_FSIZE, (3072, limits[1]))
            assert w.ok("window_convert", **{"from": str(old)})["coming"]["left"] == 2
            until = time.monotonic() + 20
            while True:
                progress = w.ok("window_convert")["coming"]
                if "waits" in progress:
                    break
                assert time.monotonic() < until, progress
                time.sleep(.02)
            assert progress["failed"] == 0 and progress["left"] == 2, progress
            assert not list((root / "packs").iterdir())
            resource.prlimit(pid, resource.RLIMIT_FSIZE, limits)
            report = finished(w)
            assert report["packs"] == 2 and not report["failed"], report
            assert {p: p.read_bytes() for p in old.rglob("*") if p.is_file()} == original
        finally:
            close(w)
        print("A short write paused the import, then both packs arrived unchanged.")


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    root, old = base / "new", base / "old"
    os.environ["AUTO_PROJECTS_FILE"] = str(base / "projects.json")
    shutil.copytree(fixture, old)
    root.mkdir()
    (root / "library.json").write_text('{"format":2}')
    ids = [{"id": folder.name} for folder in (old / "packs").iterdir() if folder.is_dir()]
    plan = {"from": str(old), "at": "2026-01-02T04:00:00.000Z", "packs": ids, "leftOut": [], "failed": []}
    (root / "coming.json").write_text(json.dumps(plan))
    # Hold a shell connection open past its answer. The worker completing
    # the requested copy must not start another one in the same turn.
    shell = Window(root)
    try:
        assert shell.ok("model_list", pack="An older pack")["total"] == 1
        time.sleep(.25)
        assert shell.ok("pack_list")["coming"]["left"] == 1
        assert not list((root / "work/import").iterdir())
    finally:
        close(shell)
    peer = subprocess.Popen([exe, "mcp", "--library", root], stdin=subprocess.PIPE,
                            stdout=subprocess.PIPE, text=True, encoding="utf-8")
    try:
        for i, (method, params) in enumerate([
            ("initialize", {"protocolVersion": "2025-06-18"}),
            ("tools/call", {"name": "pack_list", "arguments": {}}),
        ]):
            peer.stdin.write(json.dumps(dict(jsonrpc="2.0", id=i + 1, method=method, params=params)) + "\n")
            peer.stdin.flush()
            result = json.loads(peer.stdout.readline())["result"]
            assert not result.get("isError"), result
        assert json.loads(result["content"][0]["text"])["total"] == 2
        until = time.monotonic() + 30
        while (root / "coming.json").exists():
            assert time.monotonic() < until
            time.sleep(.02)
        assert json.loads((root / "converted.json").read_bytes())["report"]["packs"] == 2
    finally:
        peer.stdin.close()
        assert peer.wait(timeout=10) == 0
    print("An idle MCP connection finished a pending import after listing the packs.")
