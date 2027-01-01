"""Exercise removal history only in a disposable shared project list."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()


def call(*args, error=None, **kwargs):
    proc = subprocess.run([exe, *args, "--json", "--standalone"], capture_output=True, timeout=20, **kwargs)
    data = json.loads(proc.stdout)
    assert data.get("error", {}).get("code") == error, (args, data)
    return data


def put_back(name, error=None):
    return call("project", "put-back", name, error=error)


with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    book = root / "shared" / "projects.json"
    library = root / "lib"
    os.environ.update(AUTOMODEL_LIBRARY=str(library), AUTO_PROJECTS_FILE=str(book))
    folder = root / "boats"
    folder.mkdir()
    project = call("project", "set", "Boats", "--folder", folder)
    pack_id = call("pack", "create", "Sails", cwd=folder)["id"]
    manifest = library / "packs" / pack_id / "pack.json"
    original = manifest.read_bytes()

    if sys.platform == "linux":
        import resource
        import signal

        def short_write():
            signal.signal(signal.SIGXFSZ, signal.SIG_IGN)
            resource.setrlimit(resource.RLIMIT_FSIZE, (64, 64))

        before = book.read_bytes()
        proc = subprocess.run([exe, "project", "remove", "Boats", "--standalone", "--json"],
                              capture_output=True, preexec_fn=short_write, timeout=20)
        assert proc.returncode != 0 and book.read_bytes() == before
        call("project", "put-back", error="not_found")

    assert call("project", "remove", "Boats")["packs"] == 1
    history = library / "work/removed-projects"
    pending = next(history.glob("*.json"))
    saved = pending.read_bytes()
    other = call("project", "set", "Carts", "--folder", folder)
    put_back(project["id"], "conflict")
    call("project", "remove", other["id"])
    restored = put_back(project["id"])
    assert restored == dict(project, packs=1) and manifest.read_bytes() == original
    assert call("pack", "list")["items"][0]["project"] == "Boats"
    assert call("project", "list")["total"] == 1

    # An interrupted remove or restore can leave the record beside a live ID.
    pending.write_bytes(saved)
    put_back(project["id"], "not_found")
    assert not pending.exists() and manifest.read_bytes() == original

    for n in range(51):
        name = f"Project {n}"
        call("project", "set", name, "--folder", "null")
        call("project", "remove", name)
    put_back("Project 0", "not_found")
    assert call("project", "put-back")["name"] == "Project 50"
    assert put_back("project 1")["name"] == "Project 1"
    assert manifest.read_bytes() == original
    print("A shared folder conflict preserved the removed project. The last 50 removals survived restarts.")
