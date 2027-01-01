"""Exercise the pinned Flesh Shape API through the packaged model helper."""
import json
from pathlib import Path
import re
import subprocess
import sys

helper = Path(sys.argv[1]).resolve()
source = Path(__file__).resolve().parents[2] / "node_modules/flesh/src/ts/shape.ts"
body = source.read_text().split("export class Shape {", 1)[1].split("\n}", 1)[0]
methods = set(re.findall(r"^  (\w+) *(?:\(|=)", body, re.MULTILINE)) - {"constructor"}
assert {"morph", "glow", "paintFaces", "lean"} <= methods
for name in sorted(methods):
    for arg in ("", "2" if name == "glow" else "false"):
        code = ('import { drum } from "flesh"; export default { Test: '
                'drum(.12,.28,6).stand().up(2.42).color("#ffdf9a").' + name + '(' + arg + ') }')
        job = json.dumps(dict(name="Test", script=code)).encode()
        reply = subprocess.check_output([helper, "--job", "5"], input=job, stderr=subprocess.PIPE, timeout=15)
        message = json.loads(reply.split(b"\n", 1)[0]).get("wrong", "")
        # No-argument calls are valid for methods such as stand and smooth.
        for fragment in ("Only one shape", "cannot read property", "not iterable",
                         "not a function", "NaN", "doesn't import it"):
            assert fragment not in message, (name, arg, message)
        if name == "glow":
            assert '.glow("#ffdf9a", 2)' in message, message
print(f"Checked {len(methods)} shape methods with missing and wrong arguments")
