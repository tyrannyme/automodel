"""Compare converted examples by value, including sidecars and exact review transparency."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

fixtures = Path(__file__).resolve().parents[2] / "fixtures"
old = fixtures / "format"
want = fixtures / "format-2"


def files(root):
    return {p.relative_to(root): hashlib.sha256(p.read_bytes()).digest()
            for p in root.rglob("*") if p.is_file()}


def compare(a, b, key):
    if a == b:
        return
    if isinstance(a, dict) and isinstance(b, dict):
        for k in a.keys() | b.keys():
            compare(a.get(k), b.get(k), f"{key}.{k}")
    elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            compare(x, y, f"{key}[{i}]")
    else:
        raise AssertionError(f"{key}: {str(a)[:130]} != {str(b)[:130]}")


with tempfile.TemporaryDirectory() as tmp:
    target = Path(tmp) / "library"
    initial = files(old)
    cmd = [sys.argv[1], "library", "convert", old / "packs-data", "--to", target]
    partial = target.with_suffix(".partial")
    (partial / "packs").mkdir(parents=True)
    (partial / ".converting").write_text("1")
    precious = partial / "packs" / "notes"
    precious.write_text("keep this")
    assert subprocess.run(cmd, capture_output=True).returncode != 0
    assert precious.read_text() == "keep this"
    partial.rename(partial.with_suffix(".unrelated"))
    subprocess.run([sys.argv[1], "pack", "list", "--standalone", "--library", target],
                   capture_output=True, check=True)
    pristine = files(target)
    assert json.loads(subprocess.check_output([*cmd, "--plan"]))["packs"] == 2
    assert files(target) == pristine
    report = json.loads(subprocess.check_output(cmd))
    assert report["packs"] == 2 and not report["failed"] and not report["leftOut"], report
    assert initial == files(old)
    assert files(target)[Path("library.json")] == pristine[Path("library.json")]
    compare(json.loads((target / "settings.json").read_text()),
            json.loads((want / "settings.json").read_text()), "settings.json")
    for pack in (target / "packs").iterdir():
        ref = want / "packs" / pack.name
        actual, expected = files(pack), files(ref)
        assert actual.keys() == expected.keys(), actual.keys() ^ expected.keys()
        for path in actual:
            if actual[path] == expected[path]:
                continue
            if path.suffix == ".json" and "effects" not in path.parts:
                compare(json.loads((pack / path).read_text()), json.loads((ref / path).read_text()), path)
            else:
                raise AssertionError(path)
    before = files(target)
    repeated = json.loads(subprocess.check_output(cmd))
    assert repeated["packs"] == 0 and len(repeated["already"]) == 2
    after = files(target)
    del before[Path("converted.json")], after[Path("converted.json")]
    assert after == before and files(old) == initial
    print("Both packs match and repeating conversion changed only the report")
