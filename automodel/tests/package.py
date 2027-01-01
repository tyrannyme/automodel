"""The packaged program is a real command: package.py COMMAND [COMMAND...] with the AppImage, or with the installed
.exe and .com on Windows. A home of its own keeps what the AppImage registers away from the real one."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

QUIET = dict(creationflags=0x08000000) if os.name == "nt" else {}


def run(command, *args, **more):
    return subprocess.run([command, *args], capture_output=True, timeout=30, **QUIET, **more)


def check(command, library, name):
    version = run(command, "version", "--json", stdin=subprocess.DEVNULL)
    assert version.returncode == 0 and not version.stderr, version
    version = json.loads(version.stdout)["version"]
    wrong = run(command, "nonsense", stdin=subprocess.DEVNULL)
    assert wrong.returncode == 2 and json.loads(wrong.stdout)["error"]["code"] == "bad_input" and not wrong.stderr, wrong

    pipe = subprocess.Popen([command, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **QUIET)

    def ask(method, **params):
        # The next question waits for this answer, so a launcher that holds text back until the end hangs here.
        pipe.stdin.write(json.dumps(dict(jsonrpc="2.0", id=method, method=method, params=params), ensure_ascii=False).encode() + b"\n")
        pipe.stdin.flush()
        reply = json.loads(pipe.stdout.readline())
        assert reply["id"] == method and "result" in reply, reply
        return reply["result"]

    try:
        hello = ask("initialize", protocolVersion="2025-06-18", capabilities={}, clientInfo=dict(name="test", version="1"))
        assert hello["serverInfo"]["version"] == version, hello
        assert ask("tools/list")["tools"]
        made = ask("tools/call", name="pack_create", arguments=dict(name=name, style="Straw, clay and lime. " * 200))
        assert not made.get("isError"), made
        # Longer than any pipe holds.
        ask("tools/call", name="pack_list", arguments=dict(find="é" * 400_000))
        assert name in json.dumps(ask("tools/call", name="pack_list", arguments={}), ensure_ascii=False)
        pipe.stdin.close()
        assert pipe.wait(timeout=20) == 0
        assert not (said := pipe.stderr.read()), said
    finally:
        if pipe.poll() is None:
            pipe.kill()
        pipe.wait()
    packs = run(command, "pack", "list", "--json", stdin=subprocess.DEVNULL)
    assert packs.returncode == 0 and name in packs.stdout.decode(), packs


with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    base = Path(tmp)
    library = base / "library"
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTOMODEL_USER_DATA=str(base / "data"))
    for name in ["AUTOMODEL_PACK", "APPIMAGE", "APPDIR"]:
        os.environ.pop(name, None)
    commands = [Path(c).resolve() for c in sys.argv[1:]]
    if os.name != "nt":
        os.environ.update(HOME=str(base), XDG_DATA_HOME=str(base / "share"))
    if sys.platform == "linux":
        run(commands[0], "version", stdin=subprocess.DEVNULL)
        commands += sorted((base / ".local/bin").iterdir())
        assert len(commands) > 1, "The AppImage registered no command"
    try:
        for i, command in enumerate(commands):
            check(command, library, f"Markt {i}, façade №{i}")
            print(command.name, "passed")
    finally:
        run(commands[0], "stop", stdin=subprocess.DEVNULL)
        for _ in range(200):
            if not (library / "engine.json").exists():
                break
            time.sleep(.02)
