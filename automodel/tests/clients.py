"""Exercise the actual command, the private engine and an MCP pipe together."""
from concurrent.futures import ThreadPoolExecutor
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
    cmd = subprocess.run([exe, *args], capture_output=True, encoding="utf-8", timeout=15)
    assert (cmd.returncode != 0) == error, (args, cmd.returncode, cmd.stdout, cmd.stderr)
    return json.loads(cmd.stdout)


def rpc(method, **params):
    peer.stdin.write(json.dumps(dict(jsonrpc="2.0", id=1, method=method, params=params)) + "\n")
    peer.stdin.flush()
    return json.loads(peer.stdout.readline())["result"]


def wait_for_shutdown():
    for _ in range(100):
        if not (Path(root) / "engine.json").exists():
            return
        time.sleep(.02)
    raise AssertionError("Engine stayed up")


def advertise(listener):
    listener.bind(("127.0.0.1", 0))
    listener.listen()
    listener.settimeout(5)
    info = dict(port=listener.getsockname()[1], token="a" * 64)
    discovery.write_text(json.dumps(info))


# Accept the control request, retire the discovery record, then close without
# replying. In the second case the next engine has already taken over.
with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=1) as pool:
    os.environ["AUTOMODEL_LIBRARY"] = tmp
    discovery = Path(tmp) / "engine.json"
    for op, key in [("status", "running"), ("stop", "stopped")]:
        for replaced in (False, True):
            with socket.socket() as old, socket.socket() as new:
                advertise(old)
                result = pool.submit(cli, op)
                with old.accept()[0] as client:
                    assert json.loads(client.makefile("rb").readline())["name"] == op
                    discovery.unlink()
                    if replaced:
                        advertise(new)
                if replaced:
                    with new.accept()[0] as client:
                        assert json.loads(client.makefile("rb").readline())["name"] == op
                        client.sendall((json.dumps({key: True}) + "\n").encode())
                assert result.result()[key] is replaced
    print("Status and stop handled shutdown and replacement during a request")


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp, "test library")
    os.environ["AUTOMODEL_LIBRARY"] = str(root)
    for args in [("engine", "stop"), ("engine", "status"), ("engine", "unexpected"),
                 ("engine", "--library"), ("engine", "--library="), ("engine", "--child", "stop"),
                 ("engine", "--pack-task", "extra"), ("status", "--force"), ("stop", "--forse")]:
        result = subprocess.run([exe, *args], capture_output=True, timeout=5)
        error = json.loads(result.stdout)["error"]
        assert result.returncode == 2 and error["code"] == "bad_input", (args, result)
        if args[0] == "stop":
            assert "automodel stop --help" in error["next"], error
    assert b"automodel engine" in subprocess.check_output([exe, "engine", "--help"], timeout=5)
    assert not root.exists()
    engine = subprocess.Popen([exe, "engine", f"--library={root}"], env={**os.environ, "AUTOMODEL_LIBRARY": tmp})
    try:
        for _ in range(100):
            status = cli("status")
            if status["running"]:
                break
            time.sleep(.05)
        assert status.get("pid") == engine.pid, status
        cli("stop", "--force")
        assert engine.wait(timeout=5) == 0
    finally:
        if engine.poll() is None:
            engine.kill()
            engine.wait()
    print("Invalid commands leave the library untouched, and a foreground engine starts and stops")


with tempfile.TemporaryDirectory() as root:
    os.environ["AUTOMODEL_LIBRARY"] = root
    assert not cli("status")["running"]
    cli("pack", "create", "Market")
    wait_for_shutdown()
    with ThreadPoolExecutor(max_workers=12) as pool:
        plans = list(pool.map(lambda i: cli("model", "plan", f"Crate {i}", "--pack", "Market"), range(24)))
    assert len({p["items"][0]["id"] for p in plans}) == len(plans)
    wait_for_shutdown()
    peer = subprocess.Popen([exe, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    try:
        assert rpc("initialize", protocolVersion="2025-06-18")["protocolVersion"] == "2025-06-18"
        assert "pack_list" in [op["name"] for op in rpc("tools/list")["tools"]]
        assert not cli("status")["running"]
        result = rpc("tools/call", name="model_list", arguments={"pack": "Market"})
        assert json.loads(result["content"][0]["text"])["total"] == 24
        pid = cli("status")["pid"]
        cli("model", "plan", "Barrel", "--pack", "Market")
        assert cli("status")["pid"] == pid
        result = rpc("tools/call", name="call_tool", arguments={"name":"model_list","input":'{"pack":"Market"}'})
        assert json.loads(result["content"][0]["text"])["total"] == 25
        assert rpc("tools/call", name="unknown")["isError"]
    finally:
        peer.stdin.close()
        assert peer.wait(timeout=5) == 0
    wait_for_shutdown()
    assert cli("model", "list", "--pack", "Market", "--standalone")["total"] == 25
    print("24 concurrent writes, shared engine, MCP pipe and shutdown passed")
    target = Path(root).parent / (Path(root).name + "-copy.zip")
    try:
        job = cli("pack", "backup", "--pack", "Market", "--no-wait", str(target))
        assert job["state"] in ("queued", "running"), job
        wait_for_shutdown()
        completed = cli("job", "wait", job["job"])
        assert Path(completed["file"]) == target and target.is_file()
        report = cli("pack", "status", "Market")
        assert report["jobs"][0]["id"] == job["job"] and report["jobs"][0]["state"] == "done"
        assert "No licence" in [issue["problem"] for issue in report["release"]["blockers"]]
        cli("pack", "create", "Forest")
        assert cli("pack", "status", "Forest")["jobs"] == []
        record = Path(root, "work", "jobs", job["job"] + ".json")
        old = json.loads(record.read_text())
        old["finishedAt"] = "2001-01-01T00:00:00.000Z"
        record.write_text(json.dumps(old))
        assert cli("pack", "status", "Market")["jobs"] == []
        assert cli("job", "list", "Market")["items"] == []
        with zipfile.ZipFile(target) as saved:
            assert saved.testzip() is None and "pack.json" in saved.namelist()
        wait_for_shutdown()
        print("The next caller collected the backup after the first caller and engine exited")
    finally:
        target.unlink(missing_ok=True)


with tempfile.TemporaryDirectory() as tmp:
    for key in ("AUTOMODEL_LIBRARY", "CATKIT_LIBRARY", "AUTOMODEL_USER_DATA", "CATKIT_USER_DATA"):
        os.environ.pop(key, None)
    os.environ.update(APPDATA=tmp, XDG_CONFIG_HOME=tmp, HOME=tmp)
    # A Mac has one fixed folder for what apps keep.
    data = Path(tmp, "Library", "Application Support") if sys.platform == "darwin" else Path(tmp)
    root = data / "Automodel" / "library"
    old = data / "CatKit" / "packs-data"
    packs = old / "packs"
    old.mkdir(parents=True)
    packs.write_text("not a folder")
    assert "next" not in cli("pack", "list", "--standalone")
    packs.unlink()
    pack = packs / "9aa17e47-ea90-4b94-9d18-dac888d4321c"
    pack.mkdir(parents=True)
    listing = cli("pack", "list")
    assert listing["total"] == 0 and Path(listing["library"]) == root, listing
    hint = listing["next"]
    assert "open Automodel" in hint and "CatKit" not in hint, hint
    assert cli("pack", "show", "Missing", error=True)["error"]["next"] == hint
    with subprocess.Popen([exe, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as peer:
        try:
            listed = rpc("tools/call", name="pack_list", arguments={})
            assert json.loads(listed["content"][0]["text"])["next"] == hint, listed
            missing = rpc("tools/call", name="pack_show", arguments={"pack": "Missing"})
            assert missing["isError"] and json.loads(missing["content"][0]["text"])["error"]["next"] == hint, missing
        finally:
            peer.stdin.close()
            assert peer.wait(timeout=5) == 0
    wait_for_shutdown()
    assert "next" not in cli("pack", "list", "--library", Path(tmp, "chosen"), "--standalone")
    for key in ("CATKIT_LIBRARY", "AUTOMODEL_LIBRARY"):
        os.environ[key] = str(root)
        assert "next" not in cli("pack", "list", "--standalone")
        del os.environ[key]
    marker = root / "converted.json"
    marker.write_text("{}")
    assert "next" not in cli("pack", "list", "--standalone")
    marker.unlink()
    cli("pack", "create", "Market", "--standalone")
    assert "next" not in cli("pack", "list", "Missing", "--standalone")
    assert set(old.rglob("*")) == {packs, pack}
    for key in ("APPDATA", "XDG_CONFIG_HOME", "HOME", "USERPROFILE"):
        os.environ.pop(key, None)
    for args in (("pack", "list", "--standalone"), ("status",)):
        assert "--library" in cli(*args, error=True)["error"]["next"]
    os.environ["AUTO_PROJECTS_FILE"] = str(Path(tmp, "projects.json"))
    assert cli("pack", "list", "--standalone", "--library", Path(tmp, "chosen"))["total"] == 0
    print("CLI and MCP explained the empty default library only before conversion")
