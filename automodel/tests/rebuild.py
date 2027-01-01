"""Linux. Rebuild the command while a worker has its graphics library mapped."""
from concurrent.futures import ThreadPoolExecutor
import ctypes
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
out = root / "out"
exe = out / "automodel"
library = out / "libwgpu_native.so"


def capture(directory, index):
    dest = directory / f"{index}.png"
    subprocess.run([exe, "scene", "capture", "Empty", "--width", "640", "--height", "360",
                    "--to", dest, "--standalone"], check=True, capture_output=True, timeout=120)
    return hashlib.sha256(dest.read_bytes()).hexdigest()


with tempfile.TemporaryDirectory() as folder:
    directory = Path(folder)
    os.environ.update(AUTOMODEL_LIBRARY=str(directory / "library"), AUTOMODEL_PACK="Rebuild")
    for args in (["pack", "create", "Rebuild"], ["scene", "create", "Empty"]):
        subprocess.run([exe, *args, "--standalone"], check=True, capture_output=True, timeout=20)
    expected = capture(directory, 0)
    # Demand a new inode even when no read faults during the brief copy.
    loaded = ctypes.CDLL(str(library))
    version = loaded.wgpuGetVersion()
    old = {path: path.stat().st_ino for path in (library, exe, out / "small")}
    count = 0
    with ThreadPoolExecutor(1) as pool:
        build = pool.submit(subprocess.run, [root / "automodel/build-linux", Path(sys.argv[1]).resolve()],
                            check=True, timeout=300)
        while not build.done():
            count += 1
            assert capture(directory, count) == expected
        build.result()
    assert count and all(path.stat().st_ino != inode for path, inode in old.items())
    assert loaded.wgpuGetVersion() == version
    assert capture(directory, count + 1) == expected
    print(f"{count} captures during rebuild, same pixels before and after")
