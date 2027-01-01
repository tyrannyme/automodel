"""One undo for each thing an agent did: docs/contract-2/window.md, automodel/undoing.blood."""
import copy
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time

exe = Path(sys.argv[1]).resolve()
fixture = Path(__file__).parents[2] / "fixtures/format-2"
BOX = 'import {box} from "flesh"; export default {Body: box(1, %s, 1).stand()}'


class Library:
    def __init__(self, root):
        self.root = Path(root)
        self.start()

    def start(self):
        self.engine = subprocess.Popen([exe, "engine", "--child", "--library", self.root], stdout=subprocess.DEVNULL)
        for _ in range(400):
            try:
                at = json.loads((self.root / "engine.json").read_text())
                line = socket.create_connection(("127.0.0.1", at["port"]))
                break
            except (OSError, ValueError):
                time.sleep(.02)
        self.token, self.line = at["token"], line.makefile("rw", encoding="utf-8")

    def stop(self, kill=False):
        self.line.close()
        self.engine.kill() if kill else self.engine.terminate()
        self.engine.wait(20)
        (self.root / "engine.json").unlink(missing_ok=True)

    def ask(self, op, owner="Builder", **values):
        self.line.write(json.dumps(dict(token=self.token, name=op, input=values, owner=owner)) + "\n")
        self.line.flush()
        return json.loads(self.line.readline())

    def ok(self, op, **values):
        answer = self.ask(op, **values)
        assert "error" not in answer, (op, answer)
        return answer


def without_dates(pack):
    pack = copy.deepcopy(pack)
    pack.pop("updatedAt")
    return pack


def by_id(rows, key):
    return next((r for r in rows if r["id"] == key), None)


def finished(lib, job):
    for _ in range(1500):
        told = lib.ask("job_show", job=job)
        if told.get("state") not in ("queued", "running", "waiting"):
            return told
        time.sleep(.02)
    raise AssertionError("The job didn't finish")


with tempfile.TemporaryDirectory() as root:
    shutil.copytree(fixture, root, dirs_exist_ok=True)
    lib = Library(root)
    try:
        pid = lib.ok("pack_create", name="Undoing", style="Plain")["id"]
        file = Path(root, "packs", pid, "pack.json")
        records = Path(root, "work/changes", pid)

        def whole():
            return lib.ok("window_pack", pack=pid)

        def pack():
            return without_dates(whole()["pack"])

        def last():
            return whole()["changes"][-1]

        def undo(change, **values):
            return lib.ok("window_undo", pack=pid, change=change["id"], **values)

        def person(at, was, now):
            step = {"at": at}
            if was is not None:
                step["was"] = was
            if now is not None:
                step["now"] = now
            lib.ok("window_change", pack=pid, changes=[step])

        def there_and_back(op, **values):
            """What an agent does goes and comes back whole, and neither counts twice."""
            before, known = pack(), whole().get("changes", [])
            lib.ok(op, pack=pid, **values)
            after, told = pack(), last()
            assert after != before and len(whole()["changes"]) == len(known) + 1, op
            assert told["id"][:8].isdigit() and told["by"] == "Builder" and told["what"] == op and told["total"], told
            assert "kept" not in undo(told)
            assert pack() == before, op
            assert last()["undone"] and undo(told)["already"] and pack() == before
            assert "kept" not in undo(told, again=True)
            assert pack() == after, op
            assert "undone" not in last() and undo(told, again=True)["already"] and pack() == after
            return told

        assert "changes" not in whole()
        there_and_back("pack_note", title="Plan", text="Three boxes")
        there_and_back("palette_save", name="Day", colors=[{"name": "Red", "color": "#ff0000"}, {"name": "Blue", "color": "#0000ff"}])
        there_and_back("pack_edit", style="Plainer", triangleBudget=500, license="CC0-1.0")
        told = there_and_back("model_plan", models=[{"name": n} for n in ("Box", "Lid", "Lamp")])
        assert [t["how"] for t in told["touched"]] == ["new"] * 3 and told["touched"][0]["name"] == "Box"
        box, lid, lamp = (m["id"] for m in pack()["models"])

        # Return is one change. A claim blocks it, and an in-flight build
        # must still match the model it started with before publishing.
        lib.ok("pack_keep", pack=pid, name="Planned")
        lib.ok("model_edit", pack=pid, edits=[dict(models=["Box"], brief="Turned")])
        lib.ok("claim_take", owner="Other", pack=pid, models=["Box"])
        assert lib.ask("pack_return", pack=pid, state="Planned")["error"]["code"] == "claimed"
        lib.ok("claim_release", owner="Other", pack=pid, models=["Box"])
        delayed = "for(let i=0;i<1000000;++i){} " + BOX % 1
        job = lib.ok("model_build", pack=pid, models=[{"model": "Box", "code": delayed}], preview=False)["job"]
        for _ in range(300):
            if lib.ask("job_show", job=job).get("state") == "running":
                break
            time.sleep(.01)
        else:
            raise AssertionError("Build didn't start")
        lib.ok("pack_return", pack=pid, state="Planned")
        assert finished(lib, job)["error"]["code"] == "conflict"
        back = last()
        assert back["what"] == "pack_return" and not by_id(pack()["models"], box).get("brief"), (back,by_id(pack()["models"], box))
        undo(back)
        assert by_id(pack()["models"], box)["brief"] == "Turned"
        undo(back, again=True)

        # A model's first version, and one more. The job is one change, and a version stays in the history.
        job = lib.ok("model_build", pack=pid, models=[{"model": "Box", "code": BOX % 1}, {"model": "Lid", "code": BOX % .2}])["job"]
        assert finished(lib, job)["built"] == 2
        first, built = last(), pack()
        assert first["what"] == "model_build" and [t["id"] for t in first["touched"]] == [box, lid], first
        undo(first)
        assert all(not m["versions"] and "current" not in m for m in pack()["models"])
        undo(first, again=True)
        assert pack() == built
        v1 = by_id(built["models"], box)["current"]
        lib.ok("model_refine", pack=pid, models=[{"model": "Box", "code": BOX % 2}])
        while by_id(pack()["models"], box)["current"] == v1:
            time.sleep(.02)
        second = last()
        v2 = by_id(pack()["models"], box)["current"]
        assert second["touched"][0]["version"] == v2
        undo(second)
        model = by_id(pack()["models"], box)
        assert model["current"] == v1 and len(model["versions"]) == 2
        undo(second, again=True)
        assert by_id(pack()["models"], box)["current"] == v2

        # A version the person approved stays the current one.
        lib.ok("window_judge", pack=pid, model=box, version=v2, verdict="ready")
        approved = pack()
        kept = undo(second)["kept"]
        assert [k["why"] for k in kept] == ["changed"] and pack() == approved, kept
        lib.ok("window_judge", pack=pid, model=box, version=v2, verdict="none")

        there_and_back("scene_create", name="Yard")
        scene = pack()["scenes"][0]["id"]
        here = ["scenes", scene, "objects"]
        there_and_back("scene_arrange", scene=scene, add=[{"model": "Box", "position": [i, 0, 0]} for i in range(5)], look={"preset": "sunset"})
        there_and_back("scene_arrange", scene=scene, groups=[{"name": "Row", "objects": [o["id"] for o in pack()["scenes"][0]["objects"][:2]]}])

        def objects():
            return pack()["scenes"][0]["objects"]

        # A cancelled batch has a single undo for the work that actually reached disk.
        before = pack()
        changes = len(whole()["changes"])
        job = lib.ok("model_refine", pack=pid, models=[
            {"model": "Box", "code": BOX % .75},
            {"model": "Lid", "code": "export default {Bad: undefined_name}"},
            {"model": "Lid", "code": "while (true); " + BOX % .6},
        ])["job"]
        for _ in range(500):
            if lib.ask("job_show", job=job).get("progress", "").startswith("3 of 3"):
                break
            time.sleep(.02)
        else:
            raise AssertionError("Third model didn't start")
        lib.ok("job_cancel", job=job)
        error = finished(lib, job)["error"]
        assert error["code"] == "cancelled" and error["details"]["saved"][0]["id"] == box, error
        assert error["details"]["unsaved"][0]["error"]["code"] == "failed"
        one = last()
        assert len(whole()["changes"]) == changes + 1 and one["what"] == "model_refine"
        assert [item["id"] for item in one["touched"]] == [box], one
        undo(one)
        assert [m.get("current") for m in pack()["models"]] == [m.get("current") for m in before["models"]]

        # Looking four ways adds no undo step. A saved capture stays after undo.
        start = objects()
        camera = pack()["scenes"][0].get("camera")
        lib.ok("scene_arrange", pack=pid, scene=scene, change=[{"object": start[0]["id"], "position": [4, 1, 5]}])
        move = last()
        for op, values in [("scene_show", dict(scene=scene, picture=True)),
                           ("scene_camera", dict(scene=scene, save=False, view="top")),
                           ("model_inspect", dict(model="Box", view="front")),
                           ("scene_capture", dict(scene=scene, width=320, height=180))]:
            assert lib.ok(op, pack=pid, **values)["images"]
            assert last()["id"] == move["id"] and pack()["scenes"][0].get("camera") == camera
        undo(last())
        assert objects() == start and pack()["scenes"][0].get("camera") == camera
        assert len(pack()["captures"]) == 1
        print("Partial job and move followed by four views each took one undo")

        # Two of an agent's edits, and then the person moves something: only that stays.
        a, b, c, d, e = (o["id"] for o in objects())
        start = objects()
        lib.ok("scene_arrange", pack=pid, scene=scene, change=[{"object": o, "position": [9, 0, 9]} for o in (a, b, c)])
        one = last()
        assert one["touched"][0]["objects"] == [a, b, c]
        lib.ok("scene_arrange", pack=pid, scene=scene, change=[{"object": d, "position": [7, 0, 7]}])
        two = last()
        person(here + [b, "position"], [9, 0, 9], [1, 0, 1])
        person(here + [c, "hidden"], None, True)
        kept = undo(one)["kept"]
        assert kept == [{"at": here + [b, "position"], "why": "changed"}], kept
        now = {o["id"]: o for o in objects()}
        old = {o["id"]: o for o in start}
        assert now[a] == old[a] and now[b]["position"] == [1, 0, 1] and now[d]["position"] == [7, 0, 7]
        assert now[c] == dict(old[c], hidden=True)
        undo(two)
        assert by_id(objects(), d) == old[d]
        assert "kept" not in undo(one, again=True)
        now = {o["id"]: o for o in objects()}
        assert now[a]["position"] == [9, 0, 9] and now[b]["position"] == [1, 0, 1]
        # The change that was done again goes back once more, and what the person did still stays.
        assert undo(one)["kept"] and by_id(objects(), a) == old[a] and by_id(objects(), b)["position"] == [1, 0, 1]

        # An agent's verdict goes with its review, and the person's own later one stays.
        def judged(verdict, **more):
            review = lib.ok("review_start", pack=pid, models=["Lid"], by="self", mode="ready")["id"]
            lib.ok("review_submit", review=review, verdicts=[dict(item="Lid", verdict=verdict, **more)])
            return last()

        before = pack()
        verdict = judged("ready")
        assert by_id(pack()["models"], lid)["versions"][0]["ready"]
        undo(verdict)
        assert pack() == before
        undo(verdict, again=True)
        lib.ok("window_judge", pack=pid, model=lid, version=by_id(pack()["models"], lid)["current"], verdict="revise", why="Flatter")
        undo(verdict)
        assert [r["verdict"] for r in by_id(pack()["models"], lid)["reviews"]] == ["revise"]

        # An answer to a remark the person has closed opens nothing.
        mark = lib.ok("window_remark", pack=pid, act="make", remark={"text": "Rounder"})["remark"]["id"]
        lib.ok("remark_show", remark=mark)
        lib.ok("window_remark", pack=pid, act="done", remark=mark)
        assert lib.ok("remark_answer", remark=mark, text="It is rounder now")["state"] == "done"

        # An agent's new model that stands in something the person made stays; the rest goes.
        lib.ok("model_import", pack=pid, files=[str(next(Path(root).glob("packs/*/models/*/*.glb")))], name="Barrel")
        new = last()
        barrel = new["touched"][0]["id"]
        mine = dict(old[a], id="00000000-0000-4000-8000-0000000000b1", model=barrel)
        mine.pop("group", None)
        person(here + [mine["id"]], None, mine)
        held = pack()
        assert undo(new)["kept"][0]["why"] == "used" and pack() == held and "undone" not in last()
        person(here + [mine["id"]], mine, None)
        assert "kept" not in undo(new) and not by_id(pack()["models"], barrel)

        # What an agent removed comes back with all that hung from it, and its removal isn't offered twice.
        before = pack()
        lib.ok("pack_remove", pack=pid, models=["Box"])
        removal = last()
        assert not objects()
        put_away = file.parent / "removed"
        assert len(list(put_away.iterdir())) == 1
        assert "kept" not in undo(removal) and pack() == before and not list(put_away.iterdir())
        undo(removal, again=True)
        assert len(list(put_away.iterdir())) == 1 and not objects()
        lib.ok("pack_put_back", pack=pid)
        assert pack() == before
        assert "kept" not in undo(removal) and pack() == before

        # A job that goes on after its change was taken back makes a new one.
        code = BOX.replace("export", "let n = 0; for (let i = 0; i < 6e7; i++) n += i; export") % 3
        job = lib.ok("model_refine", pack=pid, models=[{"model": "Lid", "code": BOX % .5}, {"model": "Box", "code": code}])["job"]
        lid_was = by_id(before["models"], lid)["current"]
        while by_id(pack()["models"], lid)["current"] == lid_was:
            time.sleep(.01)
        half = last()
        person(here + [e, "hidden"], None, True)
        undo(half)
        done = finished(lib, job)
        rest = last()
        assert rest["id"] != half["id"] and [t["id"] for t in rest["touched"]] == [box], (half, done)
        assert by_id(pack()["models"], lid)["current"] == lid_was
        # A build begun on a version that was taken back answers `conflict`: its answer comes too late.
        job = lib.ok("model_refine", pack=pid, models=[{"model": "Box", "code": code}])["job"]
        while lib.ok("job_show", job=job).get("state") == "queued":
            time.sleep(.01)
        time.sleep(.1)
        undo(rest)
        assert finished(lib, job)["error"]["code"] == "conflict"
        assert by_id(objects(), e)["hidden"]

        # The records outlive the engine, also when it dies between a record and its pack.
        done = whole()["changes"]
        lib.stop()
        lib.start()
        assert whole()["changes"] == done
        undo(rest, again=True)
        lib.ok("pack_note", pack=pid, title="Late", text="One")
        saved = file.read_bytes()
        count = len(whole()["changes"])
        lib.ok("pack_note", pack=pid, title="Later", text="Two")
        lib.stop(kill=True)
        file.write_bytes(saved)
        lib.start()
        assert len(whole()["changes"]) == count, "what never came about can't be taken back"
        note = last()
        saved = file.read_bytes()
        undo(note)
        lib.stop(kill=True)
        file.write_bytes(saved)
        lib.start()
        assert "undone" not in last() and "kept" not in undo(note)
        assert all(n["title"] != "Late" for n in pack()["notes"])
        saved = file.read_bytes()
        undo(note, again=True)
        lib.stop(kill=True)
        file.write_bytes(saved)
        lib.start()
        assert last()["undone"] and "kept" not in undo(note, again=True)
        assert any(n["title"] == "Late" for n in pack()["notes"])

        # Nothing of the person's is listed, and nothing of an agent's that a full disk or a broken file kept out.
        count = len(whole()["changes"])
        lib.ok("window_call", name="pack_note", input={"pack": pid, "title": "Mine", "text": "Own"})
        assert len(whole()["changes"]) == count
        saved = file.read_bytes()
        shutil.rmtree(records)
        records.write_text("in the way")
        assert "error" in lib.ask("pack_note", pack=pid, title="Lost", text="No") and file.read_bytes() == saved
        records.unlink()

        # Many things at once, and the oldest go when there are too many.
        big = [{"shape": "grid", "model": "Lid", "count": 900, "spacing": 1.5, "position": [0, 0, 0]}]
        started = time.monotonic()
        lib.ok("scene_arrange", pack=pid, scene=scene, arrays=big)
        took = time.monotonic() - started
        large = last()
        assert large["total"] == 900 and len(large["touched"][0]["objects"]) == 500
        assert len(json.dumps(large)) < 25000
        started = time.monotonic()
        undo(large)
        print(f"900 objects: {took * 1000:.0f} ms to add, {(time.monotonic() - started) * 1000:.0f} ms to take back")
        assert len(objects()) == 5
        for i in range(55):
            lib.ok("pack_edit", pack=pid, style=f"Style {i}")
        changes = whole()["changes"]
        assert len(changes) == 50 == len(list(records.iterdir()))
        assert lib.ask("window_undo", pack=pid, change=large["id"])["error"]["code"] == "not_found"
        for change in reversed(changes):
            undo(change)
        assert pack()["style"] == "Style 4"
        lib.ok("pack_delete", pack=pid, confirm="Undoing")
        lib.stop()
        lib.start()
        lib.ok("window_packs")
        assert not records.exists()
    finally:
        lib.stop(kill=True)
print("undo by change passed")
