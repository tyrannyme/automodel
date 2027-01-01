"""Exercise the first release and both clients' advice in a private library."""
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import zipfile

exe = Path(sys.argv[1]).resolve()
sample = Path(__file__).resolve().parents[2] / "fixtures/lantern.glb"


def cli(*args, failure=False, **env):
    run = subprocess.run([exe, *args, "--json"], capture_output=True, timeout=90,
                         env={**os.environ, **env})
    answer = json.loads(run.stdout)
    assert ("error" in answer) == failure, (args, str(answer)[:500])
    return answer


def mcp(tool, failure=False, **args):
    params = dict(name=tool, arguments=args)
    pipe.stdin.write(json.dumps(dict(jsonrpc="2.0", id=1, method="tools/call", params=params)) + "\n")
    pipe.stdin.flush()
    result = json.loads(pipe.stdout.readline())["result"]
    assert bool(result.get("isError")) == failure, str(result)[:500]
    return json.loads(result["content"][0]["text"])


with tempfile.TemporaryDirectory() as tmp:
    os.environ["AUTOMODEL_LIBRARY"] = str(Path(tmp) / "library")
    os.environ.pop("AUTOMODEL_PACK", None)
    assert cli("guide", "list").startswith("start ") and cli("guide", "topics") == cli("guide", "list")
    help_text = subprocess.check_output([exe, "review", "submit", "--help"], timeout=10)
    assert b"--pack" not in help_text and b"review ID" in help_text
    assert "pack list" in cli("model", "list", failure=True)["error"]["next"]
    assert "Omit --pack" in cli("review", "submit", "ID", "--pack", "Market", failure=True)["error"]["next"]
    cli("pack", "create", "Market")
    cli("model", "import", sample, "--name", "Lamp", "--pack", "Market")
    cli("model", "plan", "Unfinished", "--pack", "Market")
    if sys.platform == "linux":
        offline = dict(DBUS_SESSION_BUS_ADDRESS="unix:path=" + tmp + "/absent", XDG_RUNTIME_DIR=tmp)
        checks = cli("model", "inspect", "Lamp", "--pack", "Market", "--standalone", **offline)["checks"]
        assert checks["status"] != "unavailable", checks
    pack = cli("pack", "create", "Lights")["id"]
    cli("pack", "copy", "Market", "--models", "Lamp", "--pack", "Lights")
    check = cli("pack", "check", "Lights")
    assert all(pack in blocker["fix"] for blocker in check["blockers"]), check
    with subprocess.Popen([exe, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          text=True, encoding="utf-8") as pipe:
        try:
            for tool, inputs, hint in [("model_list", {}, "pack_list"), ("pack_show", {"pack":"Lost"}, "pack_list"),
                                       ("review_submit", {"pack":"Lights"}, "Omit pack")]:
                error = mcp(tool, failure=True, **inputs)["error"]
                assert hint in error["next"] and "--" not in error["message"], error
            status = mcp("call_tool", name="pack_status", input={"pack": "Lights"})
            assert status["release"]["next"].startswith("pack_check ")
            removal = mcp("call_tool", name="pack_remove", input={"pack":"Market", "models":["Unfinished"]})
            assert removal["next"].startswith("pack_put_back ") and removal["id"] in removal["next"]
            mcp("call_tool", name="pack_put_back", input={"pack":"Market", "removal":removal["id"]})
            blockers = mcp("pack_check", pack="Lights")["blockers"]
            assert all("automodel " not in item["fix"] and pack in item["fix"] for item in blockers)
            review = mcp("review_start", pack="Lights", models=["Lamp"])
            assert "review_submit" in review["next"] and review["images"]
            # Supply the fixture verdict to exercise the ready path.
            outcome = mcp("review_submit", review=review["id"], verdicts=[dict(item="Lamp", verdict="ready")])
            assert "pack_check" in outcome["next"] and pack in outcome["next"], outcome
        finally:
            pipe.stdin.close()
            assert pipe.wait(timeout=10) == 0
    cli("pack", "edit", "Lights", "--license", "CC0-1.0")
    cli("scene", "arrange", "--pack", "Lights", "--add", '[{"model":"Lamp"}]')
    ready = cli("pack", "check", "Lights")
    assert ready["ready"] and ready["models"] == 1, ready
    release = cli(*shlex.split(ready["next"])[1:], "--to", tmp)
    assert not release["wip"] and zipfile.is_zipfile(release["file"]), release
    assert cli("pack", "check", "Market")["models"] == 2
    print("Both clients, a reviewed single-model release and intact original pack passed")
