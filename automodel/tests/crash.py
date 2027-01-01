"""Exercise the actual engine lock and file replacement in a separate process."""
import pathlib
import subprocess
import sys
import tempfile
import time

probe = pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as temp:
    root = pathlib.Path(temp)
    source = root / "input"
    source.write_bytes(b"x" * (32 << 20))
    target = root / "data"
    old = b"previous version"
    target.write_bytes(old)
    command = [probe, "write", root, source]
    killed = 0
    for _ in range(30):
        if killed == 6:
            break
        target.write_bytes(old)
        known = set(root.iterdir())
        p = subprocess.Popen(command)
        try:
            until = time.monotonic() + 10
            while p.poll() is None and time.monotonic() < until:
                staged = set(root.iterdir()) - known - {root / "engine.lock"}
                # Windows need not update directory size until the handle closes.
                if not staged:
                    continue
                try:
                    size = next(iter(staged)).stat().st_size
                except FileNotFoundError:
                    # Rename won the race with stat. Verify it and retry.
                    break
                if sys.platform == "win32" or 0 < size < source.stat().st_size:
                    p.kill()
                    break
            status = p.wait(timeout=5)
            if status == 0:
                assert target.read_bytes() == source.read_bytes()
                continue
            assert staged and (sys.platform == "win32" or 0 < size < source.stat().st_size)
            killed += 1
            assert target.read_bytes() in (old, source.read_bytes())
        finally:
            if p.poll() is None:
                p.kill()
                p.wait()
    assert killed == 6, killed
    if sys.platform == "linux":
        import resource
        import signal

        def short_write():
            signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
            resource.setrlimit(resource.RLIMIT_FSIZE, (65536, 65536))

        before = target.read_bytes()
        failed = subprocess.run(command, preexec_fn=short_write, capture_output=True)
        assert failed.returncode != 0 and target.read_bytes() == before
    subprocess.run(command, check=True)
    assert target.read_bytes() == source.read_bytes()
    print("Six killed writers, lock recovery and complete replacement passed")
