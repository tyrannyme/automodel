"""What the window asks of the engine: docs/contract-2/window.md."""
import copy
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile
import time

from window_client import Window

fixture = Path(__file__).parents[2] / "fixtures/format-2"


def named(rows, key):
    return next(r for r in rows if key in (r["id"], r.get("name")))


with tempfile.TemporaryDirectory() as root:
    shutil.copytree(fixture, root, dirs_exist_ok=True)
    w = Window(root)
    try:
        first = w.ok("window_watch")
        assert first["all"] and w.ok("window_watch", since="other:9")["all"]
        packs = w.ok("window_packs")["items"]
        assert any("window" in p for p in packs)
        found = [(p, w.ok("window_pack", pack=p["id"])) for p in packs]
        pid, whole = next((p["id"], f) for p, f in found if any(s.get("objects") for s in f["pack"].get("scenes", [])) and any(m.get("versions") for m in f["pack"]["models"]))
        pack = whole["pack"]
        assert Path(whole["folder"], "pack.json").is_file()
        at = w.ok("window_watch")["at"]
        assert w.ok("window_watch", since=at) == {"at": at}

        # A change and its undo leave what was there, and a second look finds a change by its name.
        def saved():
            p = w.ok("window_pack", pack=pid)["pack"]
            p.pop("updatedAt")
            return p

        def same_after_undo(op, **values):
            before = saved()
            undo = w.ok(op, pack=pid, **values)["undo"]
            changed = saved()
            assert changed != before
            redo = w.ok("window_change", pack=pid, changes=undo)["undo"]
            assert saved() == before, op
            w.ok("window_change", pack=pid, changes=redo)
            assert saved() == changed
            w.ok("window_change", pack=pid, changes=undo)
            return changed

        leads = [m["id"] for m in pack["models"][:2]]
        ref = pack["references"][0]["id"]
        changes = [dict(at=[key], **({"was": pack[key]} if key in pack else {"now": value}))
                   for key, value in [("leadModels", leads), ("leadReference", ref)]]
        same_after_undo("window_change", changes=changes)
        for key, value in [("leadModels", leads * 2), ("leadModels", [ref]), ("leadReference", leads[0])]:
            invalid = dict(at=[key], now=value)
            if key in pack:
                invalid["was"] = pack[key]
            before = saved()
            assert "error" in w.ask("window_change", pack=pid, changes=[invalid]) and saved() == before

        scene = next(s for s in pack["scenes"] if s.get("objects"))
        thing = scene["objects"][0]
        spot = ["scenes", scene["id"], "objects", thing["id"], "position"]
        moved = [{"at": spot, "was": thing["position"], "now": [9, 0, 9]}] if "position" in thing else [{"at": spot, "now": [9, 0, 9]}]
        same_after_undo("window_change", changes=moved)
        watch = w.ok("window_watch", since=at)
        assert watch["packs"] == [pid] and "all" not in watch
        assert w.error("window_change", pack=pid, changes=[{"at": spot, "was": [1, 2, 3], "now": [0, 0, 0]}]) == "conflict"
        half = [{"at": ["favorite"], "was": pack.get("favorite"), "now": not pack.get("favorite")}, {"at": spot, "was": [1, 2, 3], "now": [0, 0, 0]}]
        before = saved()
        assert w.error("window_change", pack=pid, changes=half) == "conflict" and saved() == before
        for bad in (["models", pack["models"][0]["id"]], ["scenes", scene["id"]], ["formatVersion"], ["models", pack["models"][0]["id"], "versions"]):
            assert w.error("window_change", pack=pid, changes=[{"at": bad}]) == "bad_input", bad

        # What hangs from an object and its emptied group go along with it.
        group = {"id": "00000000-0000-4000-8000-0000000000a1", "name": "Pair"}
        hung = copy.deepcopy(thing)
        hung.update(id="00000000-0000-4000-8000-0000000000a2", attached={"to": thing["id"], "spot": "top"})
        base = ["scenes", scene["id"]]
        w.ok("window_change", pack=pid, changes=[
            {"at": base + ["groups", group["id"]], "now": group},
            {"at": base + ["objects", hung["id"]], "now": hung},
            {"at": base + ["objects", thing["id"], "group"], **({"was": thing["group"]} if "group" in thing else {}), "now": group["id"]},
        ])
        now = named(saved()["scenes"], scene["id"])
        changed = same_after_undo("window_change", changes=[{"at": base + ["objects", thing["id"]], "was": named(now["objects"], thing["id"])}])
        left = named(changed["scenes"], scene["id"])
        assert "attached" not in named(left["objects"], hung["id"]) and group not in left.get("groups", [])

        # Judging sets a verdict, and says how to take it back.
        model = next(m for m in pack["models"] if m.get("versions"))
        version = model["versions"][0]["id"]
        w.ok("window_judge", pack=pid, model=model["id"], version=version, verdict="none")
        changed = same_after_undo("window_judge", model=model["id"], version=version, verdict="ready")
        got = named(changed["models"], model["id"])
        assert got["current"] == version and named(got["versions"], version)["ready"]
        changed = same_after_undo("window_judge", model=model["id"], version=version, verdict="revise", why="Shorter legs")
        assert "ready" not in named(named(changed["models"], model["id"])["versions"], version)
        newer = next(m for m in pack["models"] if len(m.get("versions", [])) > 1)
        older = next(v["id"] for v in newer["versions"] if v["id"] != newer["current"])
        w.ok("window_judge", pack=pid, model=newer["id"], version=older, verdict="revise", why="Rounder")
        judged = named(saved()["models"], newer["id"])
        assert judged["current"] == newer["current"]
        last = judged["reviews"][-1]
        assert last["version"] == older and last["key"] and last["briefKey"]
        assert last["reviewer"] == "The person, by hand"
        assert w.error("window_judge", pack=pid, model=model["id"], version=version, verdict="revise") == "bad_input"
        several = [{"model": m["id"], "version": m["versions"][-1]["id"]} for m in pack["models"] if m.get("versions")][:2]
        changed = same_after_undo("window_judge", models=several, verdict="ready")
        assert all(named(changed["models"], s["model"])["current"] == s["version"] for s in several)

        picture = Path(root) / "mark.png"
        picture.write_bytes(b"\x89PNG\r\n\x1a\n")
        view = {"kind": "scene", "id": scene["id"], "name": scene["name"]}
        # A saved moment still identifies a clip that is no longer in the GLB.
        pose = dict(clip="Former walk", seconds=0.625)
        held = dict(kind="model", id=model["id"], name=model["name"], version=version, pose=pose)
        invalid = [dict(view, pose=pose), dict(held, pose={"clip": "Walk"}),
                   dict(held, pose={"seconds": 0}), dict(held, pose=dict(pose, seconds=-1))]
        folder = Path(whole["folder"]) / "remarks"
        before = set(folder.glob("*"))
        for bad_view in invalid:
            assert w.error("window_remark", pack=pid, act="make", picture=str(picture),
                           remark={"text": "Check the left foot", "view": bad_view}) == "bad_input"
        assert set(folder.glob("*")) == before
        mark = w.ok("window_remark", pack=pid, act="make",
                    remark={"text": "Check the left foot", "view": held})["remark"]
        assert mark["view"] == held
        key = mark["id"]
        approved = w.ok("window_judge", pack=pid, model=model["id"], version=version, verdict="ready")
        report = folder / (key + ".json")
        done = json.loads(report.read_text())
        assert done["state"] == "done"
        assert ["remarks", key] in [step["at"] for step in approved["undo"]]
        judged = saved()
        opened = w.ok("window_remark", pack=pid, act="reopen", remark=key)["remark"]
        assert w.error("window_change", pack=pid, changes=approved["undo"]) == "conflict"
        assert saved() == judged and json.loads(report.read_text()) == opened
        w.ok("window_remark", pack=pid, act="delete", remark=key)
        assert w.error("window_change", pack=pid, changes=approved["undo"]) == "conflict"
        assert saved() == judged and not report.exists()
        w.ok("window_remark", pack=pid, act="put back", remark=done)
        w.ok("window_change", pack=pid, changes=approved["undo"])
        assert json.loads(report.read_text()) == mark
        first_frame = dict(mark, view=dict(held, pose=dict(pose, seconds=0)))
        for bad_view in invalid:
            assert w.error("window_remark", pack=pid, act="restore", remark=key,
                           to=dict(mark, view=bad_view), was=mark["updatedAt"]) == "bad_input"
        assert w.ok("window_remark", pack=pid, act="restore", remark=key,
                    to=first_frame, was=mark["updatedAt"])["remark"] == first_frame
        w.ok("window_remark", pack=pid, act="delete", remark=key)
        for bad_view in invalid:
            assert w.error("window_remark", pack=pid, act="put back", picture=str(picture),
                           remark=dict(mark, view=bad_view)) == "bad_input"
        assert set(folder.glob("*")) == before
        assert w.ok("window_remark", pack=pid, act="put back", remark=mark)["remark"] == mark
        seen = w.ok("remark_show", owner="Builder", remark=key)["remark"]["view"]
        assert seen["version"]["id"] == version and seen["pose"] == pose
        w.ok("window_remark", pack=pid, act="delete", remark=key)

        # A remark: made, answered, done, deleted and put back.
        made = w.ok("window_remark", pack=pid, act="make", remark={"text": "Shorter legs", "view": view}, picture=str(picture))["remark"]
        assert made["state"] == "waiting" and made["picture"]
        kept = Path(whole["folder"], "remarks", made["id"] + ".png")
        assert kept.is_file()
        heard = w.ask("remark_list", owner="Builder", pack=pid)["items"]
        assert made["id"] in json.dumps(heard)
        assert w.ok("window_remark", pack=pid, act="write back", remark=made["id"], text="And wider")["remark"]["answers"][0]["by"] == "person"
        last = w.ok("window_remark", pack=pid, act="done", remark=made["id"])["remark"]
        assert last["state"] == "done"
        opened = w.ok("window_remark", pack=pid, act="reopen", remark=made["id"])["remark"]
        assert w.ok("window_remark", pack=pid, act="restore", remark=made["id"], to=last, was=opened["updatedAt"])["remark"] == last
        assert w.error("window_remark", pack=pid, act="restore", remark=made["id"], to=opened, was=opened["updatedAt"]) == "conflict"
        w.ok("window_remark", pack=pid, act="delete", remark=made["id"])
        assert not kept.exists()
        assert w.ok("window_remark", pack=pid, act="put back", remark=last, picture=str(picture))["remark"] == last
        assert w.error("window_remark", pack=pid, act="put back", remark=last) == "conflict"

        # A picture from the window is already rendered. The original
        # file stays with the caller until it gets the engine's reply.
        take = dict(pack=pid, scene=scene["id"], picture=str(picture))
        before = saved()
        folder = Path(whole["folder"]) / "captures"
        initial = set(folder.glob("*.png"))
        assert w.error("window_capture", **take) == "failed"
        picture.write_bytes(b"not a PNG")
        assert w.error("window_capture", **take) == "failed"
        with picture.open("wb") as stream:
            stream.truncate(30 * 1024 * 1024 + 1)
        assert w.error("window_capture", **take) == "failed"
        picture.write_bytes(next(fixture.glob("packs/*/captures/*.png")).read_bytes())
        assert w.error("window_capture", **dict(take, scene="unknown")) == "not_found"
        assert w.error("window_capture", **take, shot="unknown") == "not_found"
        assert saved() == before and initial == set(folder.glob("*.png"))
        shot = scene["shots"][0]
        entry = w.ok("window_capture", **take, shot=shot["id"], name="Here")["capture"]
        assert entry["scene"] == scene["id"] and entry["shot"] == shot["id"]
        assert entry["name"] == "Here" and entry["createdAt"]
        assert (folder / (entry["id"] + ".png")).read_bytes() == picture.read_bytes()
        expected = copy.deepcopy(before)
        expected["captures"].append(entry)
        assert saved() == expected
        undo = w.ok("window_call", name="pack_remove", input=dict(pack=pid, captures=[entry["id"]]))
        assert saved()["captures"] == before["captures"]
        w.ok("window_call", name="pack_put_back", input=dict(pack=pid, removal=undo["id"]))
        assert saved()["captures"][-1] == entry

        # The person's calls pass the size limit and other owners' claims; nobody else goes by that name.
        assert w.ask("claim_take", owner="Builder", pack=pid)["items"]
        assert w.ask("pack_edit", owner="Other", pack=pid, note="x")["error"]["code"] in ("claimed", "bad_input")
        w.ok("window_change", pack=pid, changes=[{"at": ["name"], "was": pack["name"], "now": "Renamed"}])
        assert w.ok("window_call", name="pack_status", input={"pack": pid})
        assert w.ask("pack_list", owner="the person")["error"]["code"] == "bad_input"
        assert w.ok("window_watch", since=at)["claims"]
    finally:
        w.ask("stop", force=True)
        w.line.close()
        w.engine.wait(timeout=5)
    print("Changes, undo, judging, remarks and news for the window passed")

if len(sys.argv) > 2:
    # A large pack, to see how long the person waits for a change.
    with tempfile.TemporaryDirectory() as root:
        shutil.copytree(fixture, root, dirs_exist_ok=True)
        w = Window(root)
        try:
            pid = w.ok("window_call", name="pack_create", input={"name": "Large"})["id"]
        finally:
            w.ask("stop", force=True)
            w.engine.wait(timeout=5)
        path = Path(root, "packs", pid, "pack.json")
        p = json.loads(path.read_text())
        ids = lambda kind: (f"{kind:08x}-0000-4000-8000-{i:012x}" for i in range(10000))
        model = {"brief": "", "tags": [], "versions": [], "reviews": []}
        p["models"] = [{**model, "id": key, "name": f"Model {i}"} for i, key in zip(range(350), ids(1))]
        scene["look"].pop("sky", None)
        for i, key in zip(range(20), ids(2)):
            p["scenes"].append({**scene, "id": key, "name": f"Scene {i}", "groups": [], "lights": [], "effects": [], "particles": [], "shots": [], "objects": [
                {"rotation": [0, 0, 0], "scale": 1, "id": o, "model": p["models"][n % 350]["id"], "position": [n, 0, i]} for n, o in zip(range(500), ids(16 + i))]})
        path.write_text(json.dumps(p))
        w = Window(root)
        try:
            for label, op, values in (("whole pack", "window_pack", {}), ("one move", "window_change", {"changes": 1}), ("500 moves", "window_change", {"changes": 500})):
                if "changes" in values:
                    s = p["scenes"][3]
                    values = {"changes": [{"at": ["scenes", s["id"], "objects", o["id"], "position"], "was": o["position"], "now": [0, 1, values["changes"]]} for o in s["objects"][-values["changes"]:]]}
                started = time.time()
                answer = w.ok(op, pack=pid, **values)
                print(f"{label}: {(time.time() - started) * 1000:.0f} ms")
                if op == "window_change":
                    w.ok(op, pack=pid, changes=answer["undo"])
        finally:
            w.ask("stop", force=True)
            w.engine.wait(timeout=5)
