"""Delay the engine through the same launcher path used by an AppImage."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
if os.name == "nt":
    raise SystemExit("This test needs a POSIX launcher")

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    launches = root / "launches"
    wrapper = root / "Automodel"
    wrapper.write_text("""#!/bin/sh
echo $$ >> "$LAUNCHES"
case "$SCENARIO" in
    slow) sleep 5 ;;
    retry) if [ ! -f "$LAUNCHES.once" ]; then touch "$LAUNCHES.once"; exit 1; fi ;;
    dead) exit 1 ;;
    timeout) sleep 31; exit 1 ;;
esac
test -e "$LAUNCHES" || exit 1
exec "$REAL_COMMAND" "$@"
""")
    wrapper.chmod(0o700)
    os.environ.update(APPDIR=str(exe.parent), APPIMAGE=str(wrapper), LAUNCHES=str(launches),
                      REAL_COMMAND=str(exe), AUTO_PROJECTS_FILE=str(root / "projects.json"))
    for scenario in ("slow", "retry", "dead", "timeout"):
        library = root / scenario
        launches.unlink(missing_ok=True)
        started = time.monotonic()
        result = subprocess.run([exe, "pack", "list", "--json", "--library", library],
                                env=dict(os.environ, SCENARIO=scenario), capture_output=True, timeout=39)
        elapsed = time.monotonic() - started
        data = json.loads(result.stdout)
        count = len(launches.read_text().splitlines())
        print(f"{scenario} launched {count} in {elapsed:.2f} s", flush=True)
        if scenario in ("slow", "retry"):
            assert result.returncode == 0 and data["total"] == 0, data
            assert count == (1 if scenario == "slow" else 2)
        else:
            assert data["error"]["code"] == "engine_unreachable", data
            if scenario == "timeout":
                assert count == 1 and 29.9 <= elapsed < 36
                # The launcher can finish on its own after the client gives up.
                time.sleep(1.5)
            else:
                assert 1 < count <= 10 and elapsed < 30
        for _ in range(100):
            if not (library / "engine.json").exists():
                break
            time.sleep(.02)
        assert not (library / "engine.json").exists()
