import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { readyReviewer, reviewRubric } from "../src/engine/lib/ready-review.ts";
import {
  addModel,
  addModelReference,
  addReference,
  addRevision,
  createPack,
  getPack,
  updateModel,
} from "../src/main/store.ts";
import { cleanFace as face, fixture, png, rendered, reviewBench } from "./reviewer.ts";

function one(t: TestContext, name: string, glb: string) {
  const bench = reviewBench(t);
  const pack = createPack("Review");
  const model = addModel(pack.id, name, `A ${name.toLowerCase()}.`);
  addRevision(pack.id, model.id, fixture(glb), "blender", "Create");
  return {
    bench,
    pack,
    model,
    saved: () => getPack(pack.id).models[0]!,
    review: (options: Parameters<typeof bench.review>[2] = {}) =>
      bench.review(pack.id, [model.id], options),
  };
}
const labels = (images: { label: string }[]) => images.map(({ label }) => label);

test("only a review's approval makes a model ready", async (t) => {
  const { bench, pack, model, saved, review } = one(t, "Chest", "lantern.glb");
  bench.answer = () => ({ verdict: "revise", defects: ["The lid floats 3 cm above the rim."] });
  const rejected = await review();
  assert.equal(saved().status, "in-progress");
  assert.deepEqual(rejected.reviews[0]!.defects, ["The lid floats 3 cm above the rim."]);
  assert.equal(rejected.reviews[0]!.reviewer, "A tester");
  const revisionId = saved().selectedRevisionId!;
  assert.deepEqual(
    rejected.images.map(({ path, label }) => ({ path, label })),
    [
      { path: `reviews/${model.id}/${revisionId}-ready-review.png`, label: "Review sheet" },
      { path: `reviews/${model.id}/${revisionId}-ready-contacts.png`, label: "Close-ups" },
    ],
  );
  for (const image of rejected.images)
    assert.ok(fs.existsSync(path.join(bench.directory, "packs", pack.id, image.path)));
  assert.deepEqual(getPack(pack.id).captures, []);
  assert.deepEqual(bench.views, ["review", "contacts"]);
  assert.deepEqual(Object.keys(rejected.timingMs), ["checks", "reviewRender"]);
  assert.equal(bench.asked[0]!.candidates[0]!.brief, "A chest.");

  addModelReference(pack.id, model.id, "Chest construction", png, "image/png");
  addReference(pack.id, "Painted style", png, "image/png");
  bench.answer = () => ({ verdict: "ready" });
  const accepted = await review();
  assert.equal(accepted.reviews[0]!.status, "ready");
  assert.deepEqual(accepted.images.slice(2), [
    { path: saved().references[0]!.path, label: "Reference: Chest construction" },
    { path: getPack(pack.id).references[0]!.path, label: "Reference: Painted style" },
  ]);

  // The approval stands while nothing it judged changes.
  updateModel(pack.id, model.id, { status: "in-progress" });
  const instant = await review();
  assert.equal(instant.reviews[0]!.carriedOver, true);
  assert.equal(saved().status, "ready");
  assert.deepEqual(instant.images, []);
  assert.equal(bench.asked.length, 2, "nobody is asked again");

  // A missing reference file drops that image and keeps the review.
  fs.rmSync(path.join(bench.directory, "packs", pack.id, saved().references[0]!.path));
  assert.deepEqual(labels((await review()).images), [
    "Review sheet",
    "Close-ups",
    "Reference: Painted style",
  ]);

  // With reviews off a model is ready once its checks pass: nothing is rendered or recorded.
  updateModel(pack.id, model.id, { status: "in-progress" });
  const [views, records] = [bench.views.length, saved().reviews?.length];
  const fast = (await review({ off: true, scope: "Off" })).reviews[0]!;
  assert.deepEqual([fast.verdict, fast.skipped, fast.reviewer], ["ready", true, "Review skipped"]);
  assert.equal(saved().status, "ready");
  assert.equal(bench.views.length, views);
  assert.equal(saved().reviews?.length, records);

  // A blockout review renders only the sheet, and keeps the status and the selected revision.
  updateModel(pack.id, model.id, { status: "in-progress" });
  bench.views.length = 0;
  bench.answer = () => ({ verdict: "revise", defects: ["The lid is half the reference size."] });
  const blockout = await review({ mode: "blockout" });
  assert.deepEqual(bench.views, ["review"]);
  assert.match(blockout.images[0]!.path, /-blockout-review\.png$/);
  assert.equal(blockout.reviews[0]!.status, undefined);
  assert.match(blockout.reviews[0]!.next!, /continue to detailing/);
  assert.deepEqual([saved().status, saved().selectedRevisionId], ["in-progress", revisionId]);
});

test("the rubric fits what is judged", () => {
  assert.match(reviewRubric("ready", false), /list every defect you find/);
  assert.match(reviewRubric("blockout", false), /rough blockout/);
  assert.doesNotMatch(reviewRubric("ready", false), /neckSeam/);
  assert.match(
    reviewRubric("ready", true),
    /forehead, brow, hairline, eyes, nose, mouth, ears, neckSeam/,
  );
});

test("a review reads only the references it shows, and only they key its verdict", async (t) => {
  const { pack, bench, saved, review } = one(t, "Chest", "lantern.glb");
  for (let index = 0; index < 20; index++)
    addReference(pack.id, `Concept ${index}`, png, "image/png");
  const { readFileSync } = fs;
  t.after(() => {
    fs.readFileSync = readFileSync;
  });
  let reads = 0;
  fs.readFileSync = ((file: fs.PathOrFileDescriptor, ...rest: unknown[]) => {
    if (String(file).includes(`${path.sep}references${path.sep}`)) reads++;
    return (readFileSync as (...args: unknown[]) => unknown)(file, ...rest);
  }) as typeof fs.readFileSync;
  const first = await review();
  assert.equal(saved().status, "ready");
  assert.equal(labels(first.images).filter((label) => label.startsWith("Reference")).length, 4);
  // Four to show, and the same four when the verdict comes in: not all twenty.
  assert.ok(reads <= 12, `read ${reads} reference files`);

  // A concept image added for something else leaves the verdict standing.
  addReference(pack.id, "Unrelated concept", png, "image/png");
  assert.equal((await review()).reviews[0]!.carriedOver, true);
  assert.equal(bench.asked.length, 1);
});

const clip = (name: string, loop: boolean, defects: string[] = []) => ({
  name,
  seconds: 1,
  loop,
  tracks: 3,
  unboundTracks: [],
  move: 0.1,
  turn: 30,
  lowest: 0,
  defects,
});
const playing =
  (clips: ReturnType<typeof clip>[]): typeof readyReviewer.play =>
  async (packId, modelId, revisionId) => ({
    packId,
    modelId,
    revisionId,
    clips,
    framesPerClip: 6,
    views: ["three-quarter", "side"],
    frameSize: 256,
    width: 1536,
    height: 768,
    base64: "FRAMES",
  });

test("an animated model plays its clips in the viewport before it can be ready", async (t) => {
  const { bench, model, saved, review } = one(t, "Critter", "jointed-critter.glb");
  const approve = () => ({ verdict: "ready", face });
  bench.answer = approve;
  const again = async (options: Parameters<typeof review>[0]) =>
    (await review(options)).reviews[0]!;
  readyReviewer.play = playing([clip("die", false), clip("walk", true)]);
  const accepted = await review();
  assert.equal(accepted.reviews[0]!.status, "ready");
  assert.deepEqual(labels(accepted.images), [
    "Review sheet",
    "Close-ups",
    "Portrait",
    "Clip playback",
  ]);
  assert.deepEqual(Object.keys(accepted.timingMs), ["checks", "reviewRender", "playback"]);

  // A defect the viewport measured keeps the model in progress, whatever the reviewer says.
  const drift = "walk loops but ends 2.0 cm and 0° away from where it starts.";
  readyReviewer.play = playing([clip("walk", true, [drift])]);
  const measured = await again({ scope: "The walk loop." });
  assert.deepEqual([measured.status, measured.defects], ["in-progress", [drift]]);

  // Without the viewport the review judges nothing: it asks for no repairs and records nothing.
  readyReviewer.play = async () => {
    throw new Error("The studio window did not answer. Try again.");
  };
  const records = saved().reviews?.length;
  const asked = bench.asked.length;
  const closed = await again({ scope: "The walk." });
  assert.deepEqual(
    [closed.status, closed.verdict, closed.unplayed, closed.defects],
    ["in-progress", "unavailable", true, []],
  );
  assert.match(
    String("reason" in closed && closed.reason),
    /could not play its clips in CatKit's viewport, so it judged nothing: The studio window/,
  );
  assert.match(closed.next!, /clips must be played before it can be ready/);
  assert.equal(bench.asked.length, asked);
  assert.equal(saved().reviews?.length, records);

  // Asked for stills, the review plays nothing. Its approval records nothing and leaves the
  // status alone; its defects count as in any review.
  readyReviewer.play = async () => assert.fail("a review of stills plays nothing");
  const still = await again({ scope: "The colours.", stills: true });
  assert.deepEqual([still.verdict, still.unplayed, still.status], ["ready", true, undefined]);
  assert.match(still.next!, /Review it without stills to make it ready/);
  assert.equal(saved().reviews?.length, records);
  assert.equal(saved().status, "in-progress");
  bench.answer = () => ({ verdict: "revise", defects: ["The lid is grey."], face });
  const grey = await again({ scope: "The lid.", stills: true });
  assert.deepEqual(
    [grey.verdict, grey.unplayed, grey.status],
    ["revise", undefined, "in-progress"],
  );
  assert.equal(saved().reviews!.at(-1)!.verdict, "revise");

  // A review that stops before playback can't make it ready either.
  bench.answer = approve;
  readyReviewer.render = async () => {
    throw new Error("Blender is busy.");
  };
  const unrendered = await again({ scope: "Busy." });
  assert.equal(unrendered.verdict, "unavailable");
  assert.equal(unrendered.modelId, model.id);
  assert.equal(saved().status, "in-progress");
});

test("a model with expressions is reviewed with each one posed", async (t) => {
  const { bench, pack, model, saved, review } = one(t, "Talking head", "expressive-head.glb");
  readyReviewer.play = playing([clip("blink", false)]);
  bench.answer = () => ({ verdict: "ready", face });
  const accepted = await review();
  assert.equal(accepted.reviews[0]!.status, "ready");
  assert.deepEqual(bench.views, ["review", "contacts", "expressions", "portrait"]);
  assert.deepEqual(labels(accepted.images), [
    "Review sheet",
    "Close-ups",
    "Expressions",
    "Portrait",
    "Clip playback",
  ]);
  assert.equal(new Set(accepted.images.map(({ path }) => path)).size, 5, "each has its own file");
  assert.deepEqual(saved().reviews?.at(-1)?.face, face);
  const cached = (await review()).reviews[0]!;
  assert.equal(cached.carriedOver, true);
  assert.deepEqual(cached.face, face);

  const judged = async (scope: string, entry: object) => {
    bench.answer = () => ({ ...entry });
    return (await review({ scope })).reviews[0]!;
  };
  const brow = await judged("The brow.", {
    verdict: "ready",
    face: { ...face, forehead: "defect: mirrored brow above the left eye" },
  });
  assert.deepEqual(
    [brow.status, brow.verdict, brow.defects],
    ["in-progress", "revise", ["forehead: mirrored brow above the left eye"]],
  );
  const hair = await judged("The hairline.", {
    verdict: "revise",
    defects: ["hair pokes through the hat", "open cuff"],
    face: { ...face, hairline: "defect: hair pokes through the hat" },
  });
  assert.deepEqual(hair.defects, ["hairline: hair pokes through the hat", "open cuff"]);

  // With no place to show up close, that picture would be the sheet's own view again.
  readyReviewer.render = async ({ view }) => ({
    ...rendered(),
    ...(view === "contacts" && {
      contactLayout: {
        coordinateOrigin: "top-left" as const,
        imageSize: { width: 768, height: 768 },
        panels: [],
      },
    }),
  });
  updateModel(pack.id, model.id, { brief: "A head that only blinks." });
  bench.answer = () => ({ verdict: "ready", face });
  assert.deepEqual(labels((await review()).images), [
    "Review sheet",
    "Expressions",
    "Portrait",
    "Clip playback",
  ]);
});
