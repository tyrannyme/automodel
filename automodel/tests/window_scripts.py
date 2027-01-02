"""Use the window as a person does, on fixtures and without a screen: python3 tests/window_scripts.py ../out/automodel-window [NAME]...

A script presses what it reads and stops where something else stands. Steps that start with "!" are what an agent does
meanwhile, with the command beside the window."""
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import threading
import time

window = Path(sys.argv[1]).resolve()
command = window.with_name("automodel")
fixtures = Path(__file__).resolve().parents[2] / "fixtures"
MODELS = ["hinged-door", "jointed-critter", "lantern"]

# name: (whether the library has a pack, the steps)
JOBS = {
    "an empty library says what to do first": (False, ["see Your library is empty", "see Bring in a model", "tap Connect an agent", "wait 200", "key Esc", "see Your library is empty"]),
    "every client can be connected with a pack open": (True, [
        step for place in ("Pack", "Models", "Review", "Scene") for step in (
            f"tap {place}", "wait 400", "key Ctrl K", "type Connect an agent", "wait 200", "key Enter", "wait 200", "see Codex", "tap Cursor", "wait 200", "see Copied. Paste it into .cursor", "tap Another client", "wait 200",
            "see Paste it into your client", "tap Done", "wait 200", "gone Another client")]),
    "a picture is saved where there was no downloads folder": (True, ["tap Models", "see Hinged-door", "tap Review", "see Say what to change", "key Ctrl K", "type Save picture", "wait 200", "key Enter", "wait 300", "see Picture saved to your downloads."]),
    "approve, undo and redo": (True, [
        "tap Models", "see Hinged-door", "tap Review", "see Say what to change", "tap Approve", "see Approved",
        "key Ctrl Z", "wait 200", "gone Approved", "key Ctrl Shift Z", "wait 200", "see Approved"]),
    "what is said arrives, and the answer leads to the new version": (True, [
        "tap Models", "tap Lantern", "key Enter", "see Version 1", "gone Pick a model first.", "key T", "type Make the handle rounder", "wait 100", "key Ctrl Enter", "see Sent",
        "!remark", "!version", "see Version 2 is here", "!answer", "see with an answer", "tap Show", "wait 400",
        "see Rounder now", "see Version 2", "tap Before", "see Version 1 of 2", "tap After", "key B", "see Version 1 of 2", "let B", "gone Version 1 of 2",
        "tap Done", "see Remark 1 is done", "gone Rounder now"]),
    "a question of the agent is answered on the same remark": (True, [
        "tap Models", "tap Lantern", "key Enter", "see Version 1", "key T", "type Make the handle rounder", "wait 100", "key Enter", "see Sent",
        "!remark", "!question", "see Remark 1 is answered", "tap Show", "wait 400", "see The upper one", "tap Reply", "wait 300", "see The upper one", "type Both, please", "wait 100", "key Esc", "see throws this reply away", "key Enter",
        "see Sent", "gone Reply", "!replied"]),
    "an empty scene shows its ground while panels open": (True, [
        "key Ctrl 4", "tap New scene", "wait 500", "see Add a model", "key Shift W", "wait 300", "see Backdrop", "key Shift W", "key Home", "wait 300", "see Add a model"]),
    "a colour that nobody chose isn't kept": (True, [
        "tap Pack", "see Pick a first colour", "key Ctrl K", "type Add a colour", "wait 200", "key Enter", "wait 200", "see #8EA3A9", "tap Models", "see Hinged-door", "tap Pack", "see Pick a first colour"]),
    "a colour begun on the page with all packs opens the open pack's colours": (True, [
        "tap Models", "see Hinged-door", "key Ctrl O", "see Newest first", "key Ctrl K", "type Add a colour", "wait 200", "key Enter", "wait 300", "see #8EA3A9", "gone A palette holds", "key Esc", "key Esc", "see Pick a first colour"]),
    "a first colour goes and comes back as often as one likes": (True, [
        "tap Pack", "tap Pick a first colour", "wait 200", "type Moss", "key Enter", "wait 500", "see Moss",
        *["key Ctrl Z", "see Undone", "wait 500", "see Pick a first colour", "key Ctrl Shift Z", "see Redone", "wait 500", "see Moss"] * 2, "key Ctrl Z", "wait 500", "see Pick a first colour"]),
    "packs go to a project together, and one Undo takes them back": (True, [
        "!packs", "key Ctrl O", "see Harbour Boats", "see Meadow", "tap Search 4 packs", "type harbour", "wait 200", "gone Meadow",
        "key Tab", "key Tab", "key Ctrl A", "wait 100", "tap Move 2 to project", "type Harbour", "wait 100", "key Enter", "see Made “Harbour”.", "wait 600", "key Esc", "see Meadow", "tap Harbour", "wait 200", "gone Meadow", "see Boats", "see Lights",
        "key Ctrl Z", "see Undone", "wait 600", "key Ctrl Shift Z", "see Redone", "wait 600", "!sorted", "key Esc", "see Meadow", "key Ctrl K", "type market", "wait 100", "see Projects", "key Enter", "wait 200", "gone Boats"]),
    # press and release are two events with a picture between them, as from a hand: "tap" sends both before a list is drawn
    "a list stays open when its button is let go": (True, [
        "tap Models", "tap Jointed-critter", "key Enter", "see Version 1", "key N", "key End", "wait 200", "motion",
        *[step for way in (["wait 400"], ["wait 30"], ["wait 200", "move 787 706", "wait 50"]) for step in (
            "move 785 705", "see die", "press", *way, "release", "wait 400", "see At rest", "see die", "key Esc", "wait 400", "gone At rest", "see die")],
        "key Space", "move 785 705", "press", "wait 200", "release", "wait 400", "see At rest", "tap walk", "wait 400", "gone At rest", "see walk",
        "tap More tools", "wait 500", "move 1145 665", "press", "wait 300", "release", "wait 400", "see Ground grid", "tap Front", "wait 400", "gone Ground grid"]),
    "every place opens by key and by name": (True, [
        "key Ctrl 1", "see Style", "key Ctrl 2", "see Lantern", "key Ctrl 3", "see Say what to change", "key Ctrl O", "see Yard",
        "key Ctrl K", "type wireframe", "wait 100", "key Esc"]),
}


def play(name, filled, steps):
    with tempfile.TemporaryDirectory(prefix="automodel-window-") as tmp:
        root = Path(tmp)
        env = {k: v for k, v in os.environ.items() if k not in ("DISPLAY", "WAYLAND_DISPLAY")}
        env.update(AUTOMODEL_LIBRARY=str(root / "library"), AUTOMODEL_USER_DATA=str(root / "data"), HOME=str(root), AUTO_PROJECTS_FILE=str(root / "projects.json"), AUTOMODEL_AGENT="Builder")

        def agent(*words):
            done = subprocess.run([command, *words, "--json"], env=env, capture_output=True, encoding="utf-8", timeout=60)
            assert done.returncode == 0, (words, done.stdout, done.stderr)
            return json.loads(done.stdout)

        def does(what):
            if what == "remark":
                left = time.time() + 20
                while not agent("remark", "list", "Yard")["items"]:
                    assert time.time() < left, "the remark never came"
                    time.sleep(.1)
            elif what == "version":
                agent("model", "import", str(fixtures / "lantern.glb"), "--model", "Lantern", "--pack", "Yard")
            elif what == "packs":
                for more in ["Harbour Boats", "Harbour Lights", "Meadow"]:
                    agent("pack", "create", more)
            elif what == "sorted":
                agent("pack", "sort", "Meadow", "--project", "Market", "--new-project")
            elif what == "question":
                agent("remark", "answer", agent("remark", "list", "Yard")["items"][0]["id"], "The upper one, or both?")
            elif what == "replied":
                found = agent("remark", "wait", "--pack", "Yard")["remark"]
                assert [(a["by"] == "person", a["text"]) for a in found["answers"]] == [(False, "The upper one, or both?"), (True, "Both, please")], found
            elif what == "answer":
                agent("remark", "answer", agent("remark", "list", "Yard")["items"][0]["id"], "Rounder now, all the way round.")

        # one engine for all of it, as when an agent works beside the window
        if filled:
            agent("pack", "create", "Yard")
            agent("model", "import", *[str(fixtures / f"{m}.glb") for m in MODELS], "--pack", "Yard")
        lines, waits, trouble = ["size 1280 800", "wait 500"], [], []
        for n, step in enumerate(steps):
            if not step.startswith("!"):
                lines.append(step)
                continue
            # the window reaches the mark, the agent works, and its work reaches the window
            waits.append((root / f"{n}.bmp", step[1:]))
            lines += [f"shot {root / f'{n}.bmp'}", "pause 6000"]
        (root / "steps").write_text("\n".join(lines) + "\n", encoding="utf-8")

        def beside():
            try:
                for mark, what in waits:
                    left = time.time() + 40
                    while not mark.exists():
                        if time.time() > left:
                            return
                        time.sleep(.02)
                    does(what)
            except AssertionError as problem:
                trouble.append(problem)

        other = threading.Thread(target=beside, daemon=True)
        other.start()
        try:
            left = subprocess.run([window, *(["Yard"] if filled else []), "--script", root / "steps"], env=env, capture_output=True, encoding="utf-8", timeout=240)
        finally:
            subprocess.run([command, "stop"], env=env, capture_output=True, timeout=20)
        words = left.stderr.strip().splitlines()
        return left.returncode == 0 and not trouble, " ".join(map(str, trouble)) or (words[-1] if words else f"ended with {left.returncode}")


wanted = sys.argv[2:]
results = {}
jobs = [threading.Thread(target=lambda n=n, j=j: results.__setitem__(n, play(n, *j))) for n, j in JOBS.items() if not wanted or any(w in n for w in wanted)]
for job in jobs:
    job.start()
for job in jobs:
    job.join()
for name, (fine, said) in results.items():
    print("ok  " if fine else "FAIL", name, "" if fine else f"\n     {said}")
sys.exit(0 if len(results) == len(jobs) and all(fine for fine, _ in results.values()) else 1)
