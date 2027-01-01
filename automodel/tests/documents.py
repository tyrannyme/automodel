"""Read a large reference back through the public command, including every page boundary."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

exe = Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    library = root / "lib"

    def cli(*args, error=False):
        proc = subprocess.run([exe, *args, "--library", library, "--standalone", "--json"],
                              timeout=15, capture_output=True)
        assert bool(proc.returncode) == error, (args, proc.stdout[:500])
        return json.loads(proc.stdout)

    pack = cli("pack", "create", "Kit")["id"]
    source = root / "Guide.md"
    heading = "ä" * 4111 + "\r\n"
    blank = "# Œuvre\n" + "b" * 6100 + "\r\n\r\n"
    body = heading + blank + "Amber " + "c" * 5400 + " Ochre\n" + "🌱" * 61001
    source.write_bytes(body.encode())
    cli("reference", "add", source, "--pack", pack)
    read = ["reference", "read", source.name, "--pack", pack]
    rows = []
    while True:
        data = cli(*read, "--page", str(len(rows) + 1))
        assert data["items"]
        rows.extend(data["items"])
        if "next" not in data:
            break
        assert f'--page {len(rows)+1}' in data["next"]
    assert [r["page"] for r in rows] == list(range(1, data["pages"] + 1))
    assert all(len(r["text"].encode("utf-16-le")) <= 16000 for r in rows)
    assert rows[0]["text"] == heading and rows[1]["text"] == blank
    assert "".join(r["text"] for r in rows) == body
    assert cli(*read, "--query", "OCHRE amber")["items"] == [rows[2]]
    assert cli(*read, "--query", "amber purple")["items"] == []
    assert cli(*read, "--view", error=True)["error"]["code"] == "bad_input"
    source.write_bytes(bytes(5 * 1024 * 1024 + 1))
    cli("reference", "add", source, "--pack", pack, error=True)
    assert cli("reference", "list", "--pack", pack)["total"] == 1
    print(len(rows), "lossless Markdown pages, multi-word search and size limit passed")
