"""Pass the published script cases through the same Blood helper used for builds."""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time

cases = Path(__file__).resolve().parents[2] / "tests/contract/scripts"
expected = json.loads((cases / "expected.json").read_text())["scripts"]
with tempfile.TemporaryDirectory() as temp:
    out = Path(temp)
    for name, want in expected.items():
        folder = cases / name
        job = json.loads((folder / "job.json").read_text())
        job["script"] = (folder / "script.ts").read_text()
        job["modules"] = {p.stem: p.read_text() for p in (folder / "modules").glob("*.ts")}
        job["references"] = {key: base64.b64encode((folder / file).read_bytes()).decode()
                             for key, file in job.get("references", {}).items()}
        for key in ("change", "model"):
            if key in job:
                job[key] = base64.b64encode((out / (job[key] + ".glb")).read_bytes()).decode()
        source = out / "job.json"
        source.write_text(json.dumps(job))
        start = time.monotonic()
        header = json.loads(subprocess.check_output([*sys.argv[1:3], source, out / name]))
        print(name, round((time.monotonic() - start) * 1000, 2), "ms", flush=True)
        for key in ("printed", "modules", "notes"):
            assert header.get(key) == want[key], (key, header.get(key), want[key])
        for field, ext in (("sha256", ".glb"), ("vox", ".vox")):
            if field in want:
                assert hashlib.sha256((out / (name + ext)).read_bytes()).hexdigest() == want[field]
