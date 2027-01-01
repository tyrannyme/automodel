"""Exercise a 500-pack sort, killing the writer on each side of commit."""
import json
import os
from pathlib import Path
from subprocess import Popen, PIPE, check_output, run as execute
import sys
import tempfile
import time
import uuid

exe = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    os.environ.update(AUTOMODEL_LIBRARY=str(root / "lib"), AUTO_PROJECTS_FILE=str(root / "projects.json"))
    base = [exe]

    def run(*args):
        return json.loads(check_output([*base, *args, "--json", "--standalone"]))

    one = run("pack", "create", "Item000")
    library = root / "lib"
    files = [library / "packs" / one["id"] / "pack.json"]
    item = json.loads(files[0].read_bytes())
    names = [item["name"]]
    for i in range(1, 500):
        item["name"] = f"Item{i:03d}"
        names.append(item["name"])
        file = library / "packs" / str(uuid.uuid4()) / "pack.json"
        file.parent.mkdir()
        file.write_text(json.dumps(item))
        files.append(file)
    cmd = ["pack", "sort", *names, "--project", "Harbour", "--new-project"]
    staging = library / "work/sorting"
    if sys.platform == "linux":
        import resource
        import signal

        # Individual manifests fit, but the single undo log will not.
        def short_write():
            signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
            resource.setrlimit(resource.RLIMIT_FSIZE, (4096, 4096))

        previous = [file.read_bytes() for file in files]
        failed = execute([*base, *cmd, "--standalone", "--json"], capture_output=True, preexec_fn=short_write)
        assert failed.returncode != 0 and "error" in json.loads(failed.stdout)
        assert not (staging / "commit.json").exists() and len(list(staging.iterdir())) >= 500
        assert previous == [file.read_bytes() for file in files]
        print("Short write of undo history left every manifest unchanged.")

    for committed in (False, True):
        with Popen([*base, *cmd, "--json", "--standalone"], stdout=PIPE) as p:
            try:
                until = time.monotonic() + 30
                while p.poll() is None and time.monotonic() < until:
                    if (staging / ("commit.json" if committed else one["id"])).exists() or (
                            not committed and staging.exists() and any(staging.iterdir())):
                        p.kill()
                        break
                assert p.wait(timeout=5) != 0
            finally:
                if p.poll() is None:
                    p.kill()
        result = run("pack", "list")
        assert result["total"] == 500
        values = {json.loads(f.read_bytes()).get("project") for f in files}
        assert len(values) == 1 and (None not in values) == committed
        assert all(json.loads(f.read_bytes())["updatedAt"] == item["updatedAt"] for f in files)
    assert run("pack", "unsort")["changed"] == 500
    start = time.monotonic()
    raw = check_output([*base, *cmd, "--json", "--standalone"])
    elapsed = time.monotonic() - start
    assert json.loads(raw)["changed"] == 500 and len(raw) < 512
    assert run("pack", "unsort")["changed"] == 500
    assert run("pack", "list")["unsorted"] == 500
    print(f"Both kills recovered. 500 packs sorted in {elapsed:.3f} s, {len(raw)} bytes, one undo.")

    # A later copy must keep its place when undoing a previous promotion.
    run("pack", "sort", names[1], "--older-of", names[0])
    swap = run("pack", "sort", names[1], "--front")
    run("pack", "sort", names[2], "--older-of", names[1])
    result = run("pack", "unsort", swap["sort"])
    assert result["kept"] == 1 and result["changed"] == 1, result
    assert "olderOf" not in json.loads(files[1].read_bytes())
    assert json.loads(files[2].read_bytes())["olderOf"] == files[1].parent.name
    files[1].rename(files[1].with_suffix(".offline"))
    run("pack", "sort", names[3], "--project", "Harbour")
    assert "olderOf" not in json.loads(files[2].read_bytes())
    print("A later copy stayed with its front. A missing front was repaired on the next sort.")
