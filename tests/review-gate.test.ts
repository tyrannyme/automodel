import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { readyReviewer } from "../src/engine/lib/ready-review.ts";
import {
  addModel,
  addReference,
  addRevision,
  createPack,
  findReviewRender,
  getPack,
  savePackModule,
  updateModel,
  updateModelReviews,
  updatePack,
  updateReference,
} from "../src/main/store.ts";
import { fixture, png, rendered, reviewBench } from "./reviewer.ts";

const glb = fixture("lantern.glb");
const approve = { verdict: "ready" };

function gate(t: TestContext) {
  const bench = reviewBench(t);
  const pack = createPack("Gate");
  const built = (name: string) => {
    const model = addModel(pack.id, name, "A lantern.");
    addRevision(pack.id, model.id, glb, "blender", "Create");
    return model;
  };
  const statusOf = (id: string) => getPack(pack.id).models.find((item) => item.id === id)!.status;
  return { bench, pack, built, statusOf, ready: (id: string) => bench.one(pack.id, id) };
}

test("checks that could not run keep a model in progress, even with reviews off", async (t) => {
  const { bench, pack, built, statusOf } = gate(t);
  readyReviewer.measure = async () => {
    throw new Error("Blender is not running");
  };
  for (const off of [false, true]) {
    const model = built("Lantern");
    const result = await bench.one(pack.id, model.id, { off });
    assert.equal(statusOf(model.id), "in-progress");
    assert.equal(result.verdict, "unavailable");
    assert.equal(result.unchecked, true);
    assert.match(String("reason" in result && result.reason), /could not run.*not running/);
    assert.match(result.next!, /checks could not run/);
  }
  assert.equal(bench.asked.length, 0, "nobody judges an unchecked model");
});

test("a revision saved during the review is not marked ready by that review", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  const model = built("Lantern");
  bench.answer = () => {
    addRevision(pack.id, model.id, glb, "blender", "Newer work");
    return approve;
  };
  const result = await ready(model.id);
  assert.equal(result.status, undefined);
  assert.equal(statusOf(model.id), "in-progress");
  assert.equal(result.superseded, true);
  assert.match(result.next!, /another revision was selected/);
});

test("approving a model doesn't cancel the open review of another that shares its module", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  const modules = { parts: savePackModule(pack.id, "parts", "RADIUS = 1\n").path };
  const [cup, bowl] = ["Cup", "Bowl"].map((name) => {
    const model = built(name);
    addRevision(pack.id, model.id, glb, "blender", "Use the module", { modules });
    return model;
  });
  bench.answer = () => {
    updateModel(pack.id, bowl!.id, { status: "ready" });
    return approve;
  };
  assert.equal((await ready(cup!.id)).superseded, undefined);
  assert.equal(statusOf(cup!.id), "ready");
  bench.answer = () => {
    updateModel(pack.id, bowl!.id, { brief: "A wider bowl." });
    return approve;
  };
  const changed = await ready(bowl!.id);
  assert.equal(changed.superseded, true);
  assert.match(changed.next!, /brief, acceptance or references/);
});

test("rebuilding and approving a model the brief mentions doesn't cancel an open review", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  const shade = built("Shade");
  const lantern = built("Lantern");
  updateModel(pack.id, lantern.id, { brief: "A brass lantern to stand beside the Shade." });
  bench.answer = () => {
    addRevision(pack.id, shade.id, glb, "blender", "Newer shade");
    updateModel(pack.id, shade.id, { status: "ready" });
    return approve;
  };
  assert.equal((await ready(lantern.id)).superseded, undefined);
  assert.equal(statusOf(lantern.id), "ready");
});

test("a ready model stays ready only on a revision a review approved", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  const model = built("Lantern");
  const first = getPack(pack.id).models[0]!.selectedRevisionId!;
  bench.answer = () => ({ verdict: "revise", defects: ["The handle floats."] });
  await ready(model.id);
  addRevision(pack.id, model.id, glb, "blender", "Fixed");
  bench.answer = () => approve;
  const second = getPack(pack.id).models[0]!.selectedRevisionId!;
  await ready(model.id);
  assert.equal(statusOf(model.id), "ready");
  updateModel(pack.id, model.id, { selectedRevisionId: first });
  assert.equal(statusOf(model.id), "in-progress", "the rejected revision isn't ready");
  updateModel(pack.id, model.id, { selectedRevisionId: second, status: "ready" });
  updateModel(pack.id, model.id, { selectedRevisionId: second });
  assert.equal(statusOf(model.id), "ready", "selecting the same revision changes nothing");
});

test("a verdict CatKit can't read is refused, never an approval", async (t) => {
  const { bench, built, statusOf, ready } = gate(t);
  for (const entry of [
    { verdict: "revise", defects: [{ part: "lid", issue: "floats" }] },
    { verdict: "revise" },
    { verdict: "maybe", defects: [] },
    { verdict: "ready", defects: "none" },
  ]) {
    bench.answer = () => entry;
    const model = built("Lantern");
    await assert.rejects(ready(model.id), /needs a verdict with its defects/);
    assert.equal(statusOf(model.id), "in-progress");
  }
});

test("a model with nothing built can't be marked ready", async (t) => {
  const { bench, pack, statusOf } = gate(t);
  const model = addModel(pack.id, "Empty", "");
  for (const off of [false, true])
    assert.equal((await bench.one(pack.id, model.id, { off })).verdict, "unavailable");
  assert.equal(statusOf(model.id), "planned");
});

for (const stage of ["measure", "render", "play"] as const)
  test(`cancelling during ${stage} ends the review and leaves status and history alone`, async (t) => {
    const { bench, pack, built, statusOf } = gate(t);
    const model = built("Lamp");
    if (stage === "play")
      addRevision(pack.id, model.id, fixture("jointed-critter.glb"), "blender", "Animated");
    const status = statusOf(model.id);
    const controller = new AbortController();
    readyReviewer[stage] = async () => {
      controller.abort();
      throw new Error("interrupted");
    };
    await assert.rejects(bench.one(pack.id, model.id, { abortSignal: controller.signal }), {
      name: "AbortError",
    });
    assert.equal(bench.asked.length, 0);
    assert.equal(statusOf(model.id), status);
    assert.equal(getPack(pack.id).models[0]!.reviews?.length ?? 0, 0);
  });

test("a missing GLB is unchecked, also after an approval", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  for (const cached of [false, true]) {
    const model = built("Lamp");
    if (cached) await ready(model.id);
    const revision = getPack(pack.id).models.at(-1)!.revisions[0]!;
    fs.unlinkSync(path.join(bench.directory, "packs", pack.id, revision.path));
    assert.equal((await ready(model.id)).unchecked, true);
    assert.equal(statusOf(model.id), "in-progress");
  }
});

for (const field of ["budget", "pack budget", "brief", "criteria", "reference", "reference bytes"])
  test(`changing the ${field} during judging supersedes the result`, async (t) => {
    const { bench, pack, built, statusOf, ready } = gate(t);
    const model = built("Lamp");
    addReference(pack.id, "Sketch", png, "image/png");
    const ref = getPack(pack.id).references[0]!;
    bench.answer = () => {
      switch (field) {
        case "budget":
          updateModel(pack.id, model.id, { triangleBudget: 2 });
          break;
        case "pack budget":
          updatePack(pack.id, { triangleBudget: 2 });
          break;
        case "brief":
          updateModel(pack.id, model.id, { brief: "A red lantern." });
          break;
        case "criteria":
          updateModelReviews(pack.id, model.id, { acceptance: { requiredParts: ["Lid"] } });
          break;
        case "reference":
          updateReference(pack.id, ref.id, { note: "Match the brass handle." });
          break;
        case "reference bytes":
          fs.appendFileSync(path.join(bench.directory, "packs", pack.id, ref.path), "updated");
          break;
      }
      return approve;
    };
    assert.equal((await ready(model.id)).superseded, true);
    assert.equal(statusOf(model.id), "in-progress");
    assert.equal(getPack(pack.id).models[0]!.reviews?.length ?? 0, 0);
  });

test("a reference file that was missing and came back has the model reviewed again", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  const model = built("Lamp");
  addReference(pack.id, "Concept", png, "image/png");
  const file = path.join(bench.directory, "packs", pack.id, getPack(pack.id).references[0]!.path);
  fs.unlinkSync(file);
  bench.answer = () => {
    fs.writeFileSync(file, "changed");
    return approve;
  };
  assert.equal((await ready(model.id)).superseded, true);
  bench.answer = () => approve;
  assert.equal((await ready(model.id)).carriedOver, undefined);
  assert.equal(statusOf(model.id), "ready");
});

test("present findings join new defects once, even when the verdict says ready", async (t) => {
  const { bench, pack, built, statusOf, ready } = gate(t);
  for (const defects of [[], ["Handle floats.", "Rim clips."]]) {
    const model = built("Lamp");
    bench.answer = () => ({ verdict: "revise", defects: ["Handle floats.", "Base floats."] });
    await ready(model.id);
    updateModel(pack.id, model.id, { brief: "A revised lantern." });
    bench.answer = ({ findings }) => {
      assert.deepEqual(findings, ["Handle floats.", "Base floats."]);
      return {
        verdict: "ready",
        defects,
        previous: [
          { finding: 1, status: "present" },
          { finding: 2, status: "fixed" },
        ],
      };
    };
    const result = await ready(model.id);
    assert.equal(statusOf(model.id), "in-progress");
    assert.deepEqual(result.defects, defects.length ? defects : ["Handle floats."]);
  }
});

test("a twin supplies its own close-ups if the first model could not render them", async (t) => {
  const { bench, pack, built } = gate(t);
  const models = [built("First"), built("Second")];
  let failed = false;
  readyReviewer.render = async ({ view }) => {
    bench.views.push(view!);
    if (view === "contacts" && !failed) {
      failed = true;
      throw new Error("render failed");
    }
    return rendered();
  };
  await bench.review(
    pack.id,
    models.map(({ id }) => id),
  );
  assert.deepEqual(bench.views, ["review", "contacts", "review", "contacts"]);
  assert.deepEqual(
    bench.asked[0]!.candidates.map(({ name, twinOf }) => [name, twinOf]),
    [["Second", undefined]],
  );
});

test("a twin's playback is never reused as close-ups", async (t) => {
  const { bench, pack, built } = gate(t);
  const models = [built("First"), built("Second")];
  for (const model of models)
    addRevision(pack.id, model.id, fixture("jointed-critter.glb"), "blender", "Animated");
  readyReviewer.play = async (packId, modelId, revisionId) => ({
    packId,
    modelId,
    revisionId,
    clips: [],
    framesPerClip: 6,
    views: ["three-quarter", "side"],
    frameSize: 256,
    width: 1536,
    height: 768,
    base64: "RkFNRVM=",
  });
  bench.answer = () => undefined;
  await bench.review(
    pack.id,
    models.map(({ id }) => id),
  );
  const [leader, twin] = getPack(pack.id).models;
  assert.ok(findReviewRender(pack.id, leader!.id, leader!.selectedRevisionId!, "contacts"));
  assert.equal(findReviewRender(pack.id, twin!.id, twin!.selectedRevisionId!, "contacts"), null);
});
