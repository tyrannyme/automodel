import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { box, crossing } from "../../tests/scripts.ts";
import { callers, testEngine } from "../../tests/test-engine.ts";
import { addReference, addRevision, getPack, updateModel } from "../main/store.ts";
import { faceFeatures } from "../shared/model-review.ts";
import { encodePng } from "./lib/image-limits.ts";
import { readyReviewer } from "./lib/ready-review.ts";

const build = (modelId: string) => ({ packId: "Market", modelId, note: "First", code: box() });

async function market(
  t: Parameters<typeof testEngine>[0],
  names = ["Barrel", "Crate"],
  options: Parameters<typeof testEngine>[1] = {},
) {
  const engine = testEngine(t, options);
  const { packId } = await engine.ok("create_pack", { name: "Market" });
  const { planned } = await engine.ok("plan_models", {
    packId,
    models: names.map((name) => ({ name, brief: `A ${name}` })),
  });
  const ids = Object.fromEntries(
    (planned as { name: string; id: string }[]).map(({ name, id }) => [name, id]),
  );
  return { ...engine, packId: packId as string, ids };
}

test("an agent reviews what was built, and only that makes it ready", async (t) => {
  const { call, ok, fails, packId, ids } = await market(t);
  await ok("build_models", {
    packId,
    models: [
      { model: "Barrel", code: crossing },
      { model: "Crate", code: crossing },
    ],
  });
  assert.equal(
    (await fails("edit_model", { packId, modelId: "Crate", status: "ready" })).code,
    "bad_input",
  );
  const opened = await call("review", { packId, models: ["Barrel", "Crate"], scope: "First look" });
  assert.ok(opened.ok && "result" in opened, JSON.stringify(opened));
  const { reviewId, rubric, models, answer } = opened.result.data as Record<string, any>;
  assert.match(rubric, /A defect is a concrete problem/);
  assert.match(rubric, /^Judge whether this model is ready, .*You see its brief/);
  assert.doesNotMatch(rubric, /Another agent/);
  assert.deepEqual(
    models.map((model: { name: string }) => model.name),
    ["Barrel", "Crate"],
  );
  const { shown, notShown } = opened.result.data as Record<string, any>;
  assert.deepEqual(shown, [
    "Each model's review sheet, numbered as in models",
    "Close-ups: Barrel",
  ]);
  assert.match(models[1].closeUpsOf, /^Barrel, /);
  assert.equal(opened.result.images?.length, 2);
  assert.equal(notShown, undefined);
  // The call that answers it names every model, and is refused until the verdicts are filled in.
  const [, id, given] = /^submit_review \{ reviewId: "(.+?)", verdicts: (.+) \}$/.exec(answer)!;
  assert.equal(id, reviewId);
  const template = JSON.parse(given!) as { model: string }[];
  assert.deepEqual(
    template.map(({ model }) => model),
    ["Barrel", "Crate"],
  );
  assert.equal((await fails("submit_review", { reviewId, verdicts: template })).code, "bad_input");
  // Asking again for a model takes it out of the review that waited for it.
  const first = (await ok("review", { packId, models: ["Crate"] })).reviewId;
  const second = (await ok("review", { packId, models: ["Crate"] })).reviewId;
  const open = (await ok("list_reviews", { packId })).reviews;
  assert.deepEqual(
    open.map((review: { reviewId: string }) => review.reviewId).sort(),
    [reviewId, second].sort(),
    first,
  );
  assert.deepEqual(open.at(-1).models, ["Barrel"]);
  const larger = await call("review_view", { reviewId, model: "barrel" });
  assert.ok(larger.ok && "result" in larger && larger.result.images?.length === 1);

  // Someone changes the crate while the reviewer looks at its old renders.
  await ok("refine_model", {
    packId,
    modelId: "Crate",
    note: "Lid",
    code: box(0.6),
    rebuild: true,
  });
  const judge = async (id: string, model: string) => {
    const verdicts = [{ model, verdict: "ready" }];
    return (await ok("submit_review", { reviewId: id, independent: true, verdicts })).reviews[0];
  };
  assert.equal((await judge(reviewId, "Barrel")).status, "ready");
  assert.equal((await judge(second, "Crate")).superseded, true);
  const status = (id: string) => getPack(packId).models.find((model) => model.id === id)!.status;
  assert.equal(status(ids.Barrel!), "ready");
  assert.equal(status(ids.Crate!), "in-progress");
  assert.equal(
    (await fails("submit_review", { reviewId, verdicts: [{ model: "Barrel", verdict: "ready" }] }))
      .code,
    "not_found",
  );
});

test("after a rebuild, defects stay with the reviewed revision and approvals are refused", async (t) => {
  const { ok, packId, ids } = await market(t);
  const models = ["Crate", "Barrel"];
  const buildBoth = (code: string) =>
    ok("build_models", { packId, models: models.map((model) => ({ model, code })) });
  await buildBoth(box());
  const { reviewId } = await ok("review", { packId, models });
  const crate = () => getPack(packId).models.find(({ id }) => id === ids.Crate)!;
  const reviewed = crate().selectedRevisionId;
  await buildBoth(box(0.6));
  const rebuilt = crate().selectedRevisionId;
  assert.notEqual(rebuilt, reviewed);
  updateModel(packId, ids.Crate!, { status: "ready" });
  const defects = ["The lid is missing."];
  const result = await ok("submit_review", {
    reviewId,
    verdicts: [
      { model: "Crate", verdict: "revise", defects },
      { model: "Barrel", verdict: "ready" },
    ],
  });
  assert.equal(Object.keys(result)[0], "summary");
  assert.deepEqual(result.summary, [
    "Crate — accepted revise (1 defect on the earlier revision)",
    "Barrel — refused (reviewed revision no longer selected)",
  ]);
  const { reviews } = result;
  assert.equal(reviews[0].earlierRevision, true);
  assert.equal(reviews[0].superseded, undefined);
  assert.equal(reviews[0].status, undefined);
  assert.equal(reviews[1].superseded, true);
  const saved = crate();
  assert.equal(saved.status, "ready");
  assert.equal(saved.selectedRevisionId, rebuilt);
  assert.equal(saved.reviews?.at(-1)?.revisionId, reviewed);
  assert.deepEqual(saved.reviews?.at(-1)?.defects, defects);
  const again = await ok("review", { packId, models: ["Crate"] });
  assert.deepEqual(again.models[0].lastFindings, defects);
});

test("a partial review submission reports every decision before long findings", async (t) => {
  const models = ["Crate", "Barrel", "Cart"];
  const { ok, packId, ids } = await market(t, models);
  await ok("build_models", { packId, models: models.map((model) => ({ model, code: box() })) });
  const { reviewId } = await ok("review", { packId, models });
  const crate = { model: "Crate", verdict: "ready" };
  const first = await ok("submit_review", { reviewId, verdicts: [crate] });
  assert.deepEqual(first.summary, ["Crate — accepted ready"]);
  assert.equal(first.waiting, 2);
  updateModel(packId, ids.Cart!, { brief: "A cart with tall wheels." });
  const defects = ["Missing hoop. ".repeat(40), "The base floats."];
  const last = await ok("submit_review", {
    reviewId,
    verdicts: [
      crate,
      { model: "Barrel", verdict: "revise", defects },
      { model: "Cart", verdict: "ready" },
    ],
  });
  assert.deepEqual(last.summary, [
    "Crate — refused (no longer waiting for a verdict)",
    "Barrel — accepted revise (2 defects)",
    "Cart — refused (brief, acceptance, references or style changed)",
  ]);
  assert.match(JSON.stringify(last).slice(0, 200), /Cart — refused/);
  assert.deepEqual(last.reviews[0].defects, defects);
  assert.equal(last.reviews[1].superseded, true);
});

test("a review over the limit explains how to split the work", async (t) => {
  const models = Array.from({ length: 13 }, (_, index) => `Crate ${index + 1}`);
  const { packId, fails } = await market(t, models);
  const error = await fails("review", { packId, models });
  assert.equal(error.code, "bad_input");
  assert.match(error.message, /groups of up to 12.*each group.*review ID/);
});

test("a review of many models sends six pictures, and the call that shows each of the others", async (t) => {
  const names = Array.from({ length: 12 }, (_, index) => `Crate ${index + 1}`);
  const { call, ok, packId, ids } = await market(t, names);
  await ok("build_models", { packId, models: names.map((model) => ({ model, code: crossing })) });
  // A character is judged by its portrait too.
  for (const modelId of Object.values(ids)) updateModel(packId, modelId, { tags: ["character"] });
  const png = encodePng(new Uint8Array(8 * 8 * 4).fill(90), { width: 8, height: 8 });
  addReference(packId, "Harbour", Buffer.from(png).toString("base64"), "image/png");
  const opened = await call("review", { packId, models: names });
  assert.ok(opened.ok && "result" in opened, JSON.stringify(opened));
  const { data, images } = opened.result;
  const { shown, notShown, next } = data as Record<string, any>;
  assert.equal(images?.length, 6);
  assert.equal(shown.length, 6);
  assert.match(next, /^See the pictures in notShown/);
  // Twelve portraits, of which five are here, and the close-ups they share.
  assert.deepEqual(
    notShown.map(({ view, models = [] }: { view: string; models?: string[] }) => [
      view,
      models.length,
    ]),
    [
      ["contacts", 1],
      ["portrait", 7],
      ["Reference: Harbour", 0],
    ],
  );
  const ask = async (text: string) => {
    const [, name, input] = /^(\w+) \{ (.+) \}$/.exec(text)!;
    const fields = JSON.parse(`{${input!.replace(/(\w+): (?=["[])/g, '"$1": ')}}`);
    const seen = await call(name!, fields);
    assert.ok(seen.ok && "result" in seen, `${text}: ${JSON.stringify(seen)}`);
    return { data: seen.result.data as Record<string, any>, images: seen.result.images };
  };
  for (const { call: text, view } of notShown) assert.ok((await ask(text)).images?.length, view);
  // Six at a time, and the call for the rest.
  const portraits = await ask(notShown[1].call);
  assert.deepEqual([portraits.images?.length, portraits.data.notShown.length], [6, 1]);
  const last = await ask(portraits.data.next);
  assert.deepEqual([last.images?.length, last.data.next], [1, undefined]);
  // Without models it is the whole review.
  const { reviewId } = data as Record<string, any>;
  const closeUps = await ask(`review_view { reviewId: "${reviewId}", view: "contacts" }`);
  assert.deepEqual([closeUps.data.shown.length, closeUps.data.without.length], [1, 11]);
});

test("a review of stills plays no clips, and its approval makes nothing ready", async (t) => {
  const { ok, packId, ids } = await market(t, ["Crab"]);
  const crab = new URL("../../fixtures/skinned-worm.glb", import.meta.url);
  addRevision(packId, ids.Crab!, fs.readFileSync(crab), "import", "Clips");
  const { play } = readyReviewer;
  t.after(() => Object.assign(readyReviewer, { play }));
  readyReviewer.play = async () => assert.fail("a review of stills plays nothing");
  const review = await ok("review", { packId, models: ["Crab"], stills: true });
  assert.match(review.models[0].stills, /clips were not played/);
  assert.ok(!review.models[0].views.includes("playback"));
  const { reviewId } = review;
  const face = Object.fromEntries(faceFeatures.map((key) => [key, "clean"]));
  const verdict = { model: "Crab", verdict: "ready", ...(review.models[0].needsFace && { face }) };
  const settled = await ok("submit_review", { reviewId, verdicts: [verdict] });
  assert.match(settled.summary[0], /accepted stills \(not ready until its clips play\)/);
  assert.match(settled.reviews[0].next, /Review it without stills/);
  const model = getPack(packId).models.find(({ id }) => id === ids.Crab)!;
  assert.notEqual(model.status, "ready");
  assert.equal(model.reviews?.length ?? 0, 0);
});

test("review pages identify models that share a name across folders", async (t) => {
  const names = Array.from({ length: 7 }, (_, index) => `Pot ${index}`);
  const { ok, packId, ids } = await market(t, names);
  await ok("build_models", { packId, models: names.map((model) => ({ model, code: crossing })) });
  const models = names.map((name) => ids[name]!);
  updateModel(packId, models[6]!, { name: names[0]!, folder: "Garden" });
  const { reviewId } = await ok("review", { packId, models });
  const first = await ok("review_view", { reviewId });
  assert.equal(first.shown.length, 6);
  assert.deepEqual(first.notShown, [models[6]]);
  assert.ok(first.next.includes(models[6]));
  const last = await ok("review_view", { reviewId, models: first.notShown });
  assert.deepEqual(last.shown, [models[6]]);
  assert.equal(last.next, undefined);
});

test("finished review pictures survive a restart without reopening the review", async (t) => {
  const { engine, ok, open, packId } = await market(t);
  const models = ["Barrel", "Crate"];
  await ok("build_models", { packId, models: models.map((model) => ({ model, code: crossing })) });
  const { reviewId } = await ok("review", { packId, models });
  for (const model of models)
    await ok("submit_review", { reviewId, verdicts: [{ model, verdict: "ready" }] });
  await engine.close();
  const next = open();
  t.after(() => next.close());
  const restarted = callers(next);
  assert.deepEqual((await restarted.ok("list_reviews", { packId })).reviews, []);
  const verdicts = [{ model: "Barrel", verdict: "ready" }];
  assert.equal((await restarted.fails("submit_review", { reviewId, verdicts })).code, "not_found");
  const viewed = await restarted.call("review_view", { reviewId });
  assert.ok(viewed.ok && "result" in viewed);
  assert.deepEqual(viewed.result.data, { view: "review", shown: models });
  const images = viewed.result.images!;
  assert.equal(images.length, 2);
  fs.unlinkSync(images[0]!.path);
  assert.deepEqual(await restarted.ok("review_view", { reviewId }), {
    view: "review",
    shown: ["Crate"],
    without: ["Barrel"],
  });
  fs.unlinkSync(images[1]!.path);
  assert.equal((await restarted.fails("review_view", { reviewId })).code, "not_found");
  assert.deepEqual((await restarted.ok("review_view", { reviewId, view: "contacts" })).shown, [
    "Barrel",
  ]);
});

test("a person's review waits for them", async (t) => {
  const { ok, fails, packId, ids } = await market(t);
  await ok("change_setting", { name: "review.by", value: "person" });
  await ok("create_model", build("Barrel"));
  const { reviewId } = await ok("review", { packId, models: ["Barrel"] });
  const verdicts = [{ model: "Barrel", verdict: "ready" }];
  assert.equal((await fails("submit_review", { reviewId, verdicts })).code, "needs_person");
  await ok("approve_review", { reviewId }, "shell");
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.status, "ready");
});
