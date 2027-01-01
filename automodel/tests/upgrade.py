"""Two installed versions share a private library across an engine upgrade."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

command = Path(sys.argv[1]).resolve()
windows = os.name == "nt"


def stage(parent, version, timestamp):
    home = parent / ("v" + version)
    (home / "out").mkdir(parents=True)
    exe = home / "out" / command.name
    for name in [command.name, "wgpu_native.dll" if windows else "libwgpu_native.so",
                 "small.exe" if windows else "small"]:
        shutil.copy2(command.parent / name, exe.parent / name)
    shutil.copytree(command.parents[1] / "docs" / "format-2", home / "docs" / "format-2")
    shutil.copytree(command.parents[1] / "docs" / "contract-2", home / "docs" / "contract-2")
    (home / "channel.json").write_text(json.dumps({"version": version}))
    os.utime(exe, (timestamp, timestamp))
    return exe


def run(exe, *args):
    result = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=15)
    assert result.returncode == 0, (args, result.stdout, result.stderr)
    return json.loads(result.stdout)


@contextmanager
def peer(exe):
    pipe = subprocess.Popen([exe, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def call(method="tools/call", **params):
        pipe.stdin.write(json.dumps(dict(jsonrpc="2.0", id=1, method=method, params=params)) + "\n")
        pipe.stdin.flush()
        reply = json.loads(pipe.stdout.readline())
        assert "result" in reply and not reply["result"].get("isError"), reply
        return reply["result"]

    try:
        init = call("initialize", protocolVersion="2025-06-18")
        assert init["serverInfo"]["version"] == run(exe, "version")["version"]
        yield lambda: call(name="pack_list", arguments={})
    finally:
        pipe.stdin.close()
        assert pipe.wait(timeout=10) == 0


with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    library = base / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTOMODEL_PACK="Market")
    old = stage(base, "0.9.0", 1800000200)
    new = stage(base, "0.10.0", 1800000000)
    rebuild = stage(base / "second", "0.10.0", 1800000100)
    assert run(old, "version")["version"] == "0.9.0"
    with peer(old) as first, peer(new) as second, peer(rebuild) as third:
        first()
        pid = run(old, "status")["pid"]
        run(old, "pack", "create", "Market")
        second()
        status = run(new, "status")
        assert status["version"] == "0.10.0" and status["pid"] != pid, status
        first()
        assert run(old, "status")["pid"] == status["pid"]
        third()
        updated = run(rebuild, "status")["pid"]
        assert updated != status["pid"]
        second()
        assert run(old, "status")["pid"] == updated
    for _ in range(200):
        if not (library / "engine.json").exists():
            break
        time.sleep(.02)
    assert not (library / "engine.json").exists()
    print("Newer release, same-version rebuild, MCP reconnect and shutdown passed")

    if windows:
        launcher = base / "automodel.exe"
        (base / "current").write_text("0.10.0")
        shutil.copy2(command, launcher)
        assert Path(run(new, "setup", "cursor")["add"]["command"]) == launcher
        assert Path(run(old, "setup", "cursor")["add"]["command"]) == launcher
        print("Stable Windows setup path passed")
    else:
        helper = old.with_name("small")
        helper.rename(helper.with_suffix(".real"))
        helper.write_text('#!/bin/sh\nsleep 1\nexec "$0.real" "$@"\n')
        helper.chmod(0o700)
        with peer(old) as first:
            first()
            run(old, "model", "plan", "Box")
            code = 'import {box} from "flesh"; export default {Body:box(1,1,1)}'
            job = run(old, "model", "build", "Box", "--code", code, "--no-preview", "--no-wait")["job"]
            result = subprocess.run([new, "pack", "list"], capture_output=True, timeout=20)
            assert result.returncode == 0 and b"Waiting for" in result.stderr, result
            assert run(new, "job", "wait", job)["built"] == 1
        print("An update waits for the old job to finish")
