"""Check the Linux launcher with a recording stand-in for the window."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    base = Path(tmp)
    cmd = base / "out/automodel"
    cmd.parent.mkdir()
    shutil.copy2(exe, cmd)
    (cmd.parent / "libwgpu_native.so").symlink_to(exe.parent / "libwgpu_native.so")
    (base / "docs").symlink_to(exe.parents[1] / "docs")
    root = base / "My library"
    report = base / "started"
    os.environ.update(AUTOMODEL_LIBRARY=str(base / "wrong"), REPORT=str(report))
    os.environ.pop("AUTOMODEL_PACK", None)

    def run(*args, status=0):
        library = [] if args[0] == "setup" else ["--library", root]
        process = subprocess.run([cmd, *args, *library, "--json"], capture_output=True,
                                 text=True, timeout=10)
        assert process.returncode == status, (process.stdout, process.stderr)
        return json.loads(process.stdout)

    def started(*args):
        for _ in range(400):
            if report.is_file():
                break
            time.sleep(.01)
        assert report.read_text().splitlines() == [str(root), *args]
        report.unlink()

    assert run("open", status=5)["error"]["code"] == "missing"
    window = cmd.with_name("automodel-window")
    window.write_text('#!/bin/sh\nfor value in "$AUTOMODEL_LIBRARY" "$@"; do echo "$value"; done > "$REPORT.tmp"\nmv "$REPORT.tmp" "$REPORT"\n')
    window.chmod(0o700)
    assert run("open") == {"opened": "Automodel"}
    started()
    assert run("open", "Absent", status=3)["error"]["code"] == "not_found"
    assert not report.exists()
    pack = run("pack", "create", "Rural market")
    assert run("open", "Rural market") == {"opened": "Rural market"}
    started(pack["id"])
    assert run("open", "--pack", pack["id"], "--standalone") == {"opened": "Rural market"}
    started(pack["id"])
    assert not (base / "wrong").exists()
    print("Window launch and library selection passed")

    # A PATH link must still start the selected build after the next update.
    tools = base / "My tools"
    tools.mkdir()
    link = tools / "automodel"
    os.environ["PATH"] = str(tools) + os.pathsep + os.environ["PATH"]
    link.symlink_to("/bin/false")
    portable = run("setup", "cursor")
    assert portable["add"]["command"] == str(cmd) and "note" in portable
    link.unlink()
    link.symlink_to(cmd)
    subprocess.run([link, "setup", "cursor", "--write"], cwd=base, capture_output=True, check=True)
    stored = json.loads((base / ".cursor/mcp.json").read_bytes())["mcpServers"]["automodel"]
    assert stored["command"] == str(link) and stored["args"] == ["mcp"], stored
    assert str(link) in run("setup", "codex")["add"]
    assert "note" not in run("setup", "claude")
    newer = base / "new command"
    newer.write_text('#!/bin/sh\necho "$1"\n')
    newer.chmod(0o700)
    link.unlink()
    link.symlink_to(newer)
    assert subprocess.check_output([stored["command"], *stored["args"]]) == b"mcp\n"
    print("MCP setup kept a matching PATH link across an update")

    # The installed layout has a window above out. Inside an AppImage, a
    # detached process has to own its mount even after this command exits.
    window = window.rename(base / "window")
    assert run("open") == {"opened": "Automodel"}
    started()
    image = base / "Auto Model.AppImage"
    image.write_text('#!/bin/sh\necho "$1" >> "$REPORT.image"\nexec "$APPDIR/out/automodel" "$@"\n')
    image.chmod(0o700)
    os.environ.update(APPIMAGE=str(image), APPDIR=str(base)[:-1])
    assert run("setup", "cursor")["add"]["command"] == str(cmd)
    os.environ["APPDIR"] = str(base)
    assert run("setup", "cursor")["add"]["command"] == str(image)
    assert str(image) in run("setup", "codex")["add"]
    assert run("pack", "list")["total"] == 1
    assert "engine" in (base / "started.image").read_text().splitlines()
    print("Packaged window, AppImage launch and stable setup path passed")
