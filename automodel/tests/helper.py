"""Check helper deadlines and Linux builds without a user session."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

source = Path(sys.argv[1]).resolve()


def cli(*args, failure=False):
    proc = subprocess.run([exe, *args, "--json"], env=env, capture_output=True, timeout=10)
    answer = json.loads(proc.stdout)
    assert ("error" in answer) == failure, (args, proc.returncode, str(answer)[:500])
    return answer


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    env = dict(os.environ, AUTOMODEL_LIBRARY=str(root / "library"), AUTOMODEL_PACK="Market")
    exe = source
    if sys.platform == "linux":
        env.update(PATH="", DBUS_SESSION_BUS_ADDRESS=f"unix:path={tmp}/absent", XDG_RUNTIME_DIR=tmp)
    cli("pack", "create", "Market")
    cli("model", "plan", "Box")
    code = 'import {box} from "flesh"; export default {Body:box(1,1,1).stand()}'
    build = ["model", "build", "Box", "--no-preview", "--code"]
    for flags in ([], ["--standalone"]):
        assert cli(*build, code, *flags)["built"] == 1
        error = cli(*build, "while(true){}", "--timeout-seconds", "1", *flags, failure=True)["error"]
        assert error["code"] == "script_timeout", error
    print("Engine and standalone builds stop a looping script at its deadline")

    if sys.platform != "linux":
        sys.exit(0)

    # Force a real nonzero exit without replacing the installed helper.
    env["AUTOMODEL_LIBRARY"] = str(root / "broken")
    out = root / "out"
    out.mkdir()
    exe = out / source.name
    shutil.copy2(source, exe)
    (root / "docs").symlink_to(source.parents[1] / "docs")
    (out / "libwgpu_native.so").symlink_to(source.with_name("libwgpu_native.so"))
    helper = out / "small"
    cli("pack", "create", "Market")
    cli("model", "plan", "Box")
    helper.write_text('#!/bin/sh\n/bin/cat >/dev/null\nulimit -d >> "$0.calls"\nexit 1\n')
    helper.chmod(0o700)
    for flags in ([], ["--standalone"]):
        error = cli(*build, code, *flags, failure=True)["error"]
        assert "small" in error["message"] and "/usr/bin/prlimit" in error["message"], error
    assert (out / "small.calls").read_text().splitlines() == ["8388608", "8388608"]
    print("Each failed request ran once with an 8 GiB data limit and returned advice")
