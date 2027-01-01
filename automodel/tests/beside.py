"""Window edits and agent builds must reach disk while a pack job is running."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import zipfile

exe = Path(sys.argv[1]).resolve()


def cli(*args, error=False):
    result = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=90)
    assert result.stdout, (args, result.returncode, result.stderr)
    out = json.loads(result.stdout)
    assert ("error" in out) == error, (args, out)
    return out


def window(name, **fields):
    request = dict(token=info["token"], name="window_" + name, input=dict(pack=pack, **fields))
    line.write(json.dumps(request) + "\n")
    line.flush()
    out = json.loads(line.readline())
    assert "error" not in out, (name, out)
    return out


def until(condition):
    end = time.monotonic() + 30
    while not condition():
        assert time.monotonic() < end, "Timed out waiting for the engine"
        time.sleep(.02)


def current():
    return json.loads(book.read_bytes())


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp, "library")
    os.environ.update(AUTOMODEL_LIBRARY=str(root), AUTOMODEL_PACK="Garden")
    if sys.platform == "linux":
        probe = Path(tmp, "godot-probe")
        probe.write_text('#!/bin/sh\ntouch "$0.started"\nexec sleep 30\n')
        probe.chmod(0o700)
        os.environ["AUTOMODEL_GODOT"] = str(probe)
    engine = subprocess.Popen([exe, "engine", "--child", "--library", root], stdout=subprocess.DEVNULL)
    try:
        until(lambda: (root / "engine.json").exists())
        info = json.loads((root / "engine.json").read_bytes())
        assert info["pid"] == engine.pid
        line = socket.create_connection(("127.0.0.1", info["port"]), timeout=10).makefile("rw", encoding="utf-8")
        # the engine hangs up on whoever says nothing for two seconds, and ends when nobody is left
        pack = ""
        window("packs")
        pack = cli("pack", "create", "Garden", "--license", "CC0-1.0")["id"]
        book = root / "packs" / pack / "pack.json"
        cli("model", "import", "--sample", "cart", "--sample", "lantern")
        cli("scene", "arrange", "--add", '[{"model":"Market cart"},{"model":"Street lantern"}]')
        scene = current()["scenes"][0]
        obj = scene["objects"][0]
        spot = ["scenes", scene["id"], "objects", obj["id"], "position"]
        step = dict(at=spot, now=[2, 0, 1])
        if "position" in obj:
            step["was"] = obj["position"]
        dest = Path(tmp, "Pictures")
        job = cli("pack", "pictures", "--to", dest, "--no-wait")["job"]
        until(lambda: cli("job", "show", job).get("progress"))
        before = window("watch")["at"]
        begin = time.perf_counter()
        undo = window("change", changes=[step])["undo"]
        assert current()["scenes"][0]["objects"][0]["position"] == step["now"]
        assert pack in window("watch", since=before)["packs"]
        window("change", changes=undo)
        assert current()["scenes"][0]["objects"][0] == obj
        mark = window("remark", act="make", remark={"text": "Keep the handles."})["remark"]
        assert cli("pack", "show")["packRemarks"]["items"][0]["id"] == mark["id"]
        for m in current()["models"]:
            window("judge", model=m["id"], version=m["current"], verdict="ready")
        assert cli("job", "show", job)["state"] == "running"
        print(f"Moved, undid, marked, read back and approved during rendering in {(time.perf_counter()-begin)*1000:.0f} ms")
        # A second pack job waits for the first. A build can run past both.
        queued = cli("pack", "check", "--no-wait")["job"]
        cli("model", "plan", "Post")
        code = 'import {box} from "flesh"; export default {Body:box(1,2,1).stand()}'
        build = cli("model", "build", "Post", "--code", code, "--no-preview")
        assert build["built"] == 1, build
        assert cli("job", "show", job)["state"] == "running"
        assert cli("job", "show", queued)["state"] == "queued"
        assert current()["models"][-1]["current"] == build["items"][0]["version"]["id"]
        assert cli("job", "wait", job)["models"] == 2
        assert len(json.loads((dest / "itch-images.json").read_bytes())["pieces"]) == 2
        assert cli("job", "wait", queued)["models"] == 3
        print("Built a third model while publishing the original two.")

        post = current()["models"][-1]
        window("judge", model=post["id"], version=post["current"], verdict="ready")
        archive = Path(tmp, "release.zip")
        release = cli("pack", "release", "--to", archive, "--no-wait")["job"]
        until(lambda: cli("job", "show", release).get("state") == "running")
        window("change", changes=[step])
        cli("pack", "edit", "--style", "Painted timber")
        assert cli("job", "show", release)["state"] == "running"
        assert cli("job", "wait", release)["models"] == 3
        assert current()["style"] == "Painted timber" and len(current()["releases"]) == 1
        assert current()["scenes"][0]["objects"][0]["position"] == step["now"]
        assert zipfile.is_zipfile(archive)
        print("The release recorded its shipped versions and preserved newer edits.")

        # Give the archive writer enough data for an edit after the snapshot.
        extra = book.parent / "padding.bin"
        extra.write_bytes(bytes(24 * 1024 * 1024))
        saved_mark = window("remark", act="make", remark={"text": "In this backup only."})["remark"]
        backup = Path(tmp, "backup.zip")
        job = cli("pack", "backup", backup, "--no-wait")["job"]
        until(lambda: any(j["id"] == job and j["state"] == "running" for j in window("watch").get("jobs", [])))
        window("remark", act="delete", remark=saved_mark["id"])
        assert any(j["id"] == job for j in window("watch")["jobs"])
        cli("job", "wait", job)
        with zipfile.ZipFile(backup) as z:
            assert json.loads(z.read(f"remarks/{saved_mark['id']}.json"))["text"] == saved_mark["text"]
        extra.unlink()
        print("The backup kept its snapshot of a remark deleted while saving.")
        if sys.platform == "linux":
            job = cli("pack", "check", "--godot", "--no-wait")["job"]
            until(lambda: Path(str(probe) + ".started").exists())
            assert window("pack")["pack"]["style"] == "Painted timber"
            assert cli("job", "cancel", job)["state"] == "cancelled"
            assert cli("job", "wait", job, error=True)["error"]["code"] == "cancelled"
            print("Read the pack and cancelled a running Godot probe.")

        saved = {p: p.read_bytes() for p in dest.rglob("*") if p.is_file()}
        interrupted = cli("pack", "pictures", "--to", dest, "--overwrite", "--no-wait")["job"]
        until(lambda: list(Path(tmp).glob(".pictures-*/cover.png")))
        window("remark", act="make", remark={"text": "Keep this after a crash."})
        cli("pack", "edit", "--style", "Weathered paint")
        assert cli("job", "show", interrupted)["state"] == "running"
        engine.kill()
        engine.wait(timeout=10)
        line.close()
        until(lambda: not list(Path(tmp).glob(".pictures-*")))
        assert saved == {p: p.read_bytes() for p in dest.rglob("*") if p.is_file()}
        assert cli("job", "wait", interrupted, error=True)["error"]["code"] == "interrupted"
        latest = cli("pack", "show")
        assert latest["style"] == "Weathered paint" and latest["packRemarks"]["total"] == 2
        until(lambda: not (root / "engine.json").exists())
        print("Killed the engine mid-overwrite. Its child cleaned up, and the pictures and edits survived.")
    finally:
        if engine.poll() is None:
            engine.kill()
            engine.wait(timeout=10)
