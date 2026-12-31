import assert from "node:assert/strict";
import { test } from "node:test";
import { checksReviewer } from "../src/engine/lib/ready-review.ts";
import {
  addModel,
  addRevision,
  createPack,
  getPack,
  savePackModule,
  updateModel,
} from "../src/main/store.ts";
import { cleanFace, fixture, reviewBench } from "./reviewer.ts";

test("one review covers several models, settling what it can first", async (t) => {
  const bench = reviewBench(t);
  const { views, asked } = bench;
  const pack = createPack("Chess");
  const lantern = fixture("lantern.glb");
  const modules = { chess_pieces: savePackModule(pack.id, "chess_pieces", "MITRE = 1\n").path };
  const add = (name: string, glb: Buffer, options = {}) => {
    const model = addModel(pack.id, name, `${name}, for the board.`);
    addRevision(pack.id, model.id, glb, "blender", "Create", options);
    return model;
  };
  const black = add("Bishop – Black", lantern, { modules });
  const white = add("Bishop – White", lantern, { modules });
  const cart = add("Cart", fixture("cart.glb"));
  // Its declared budget fails the automatic checks.
  const crate = add("Crate", lantern);
  updateModel(pack.id, crate.id, { triangleBudget: 4 });
  const review = async (models: string[], options: Parameters<typeof bench.review>[2] = {}) => {
    const result = await bench.review(pack.id, models, {
      scope: "Fixed the mitre slit in the chess_pieces bishop module.",
      ...options,
    });
    return {
      ...result,
      of: Object.fromEntries(result.reviews.map((item) => [item.modelId, item])),
    };
  };

  const slit = "The mitre slit is too shallow to read from the front.";
  bench.answer = ({ id }) => (id === cart.id ? undefined : { verdict: "revise", defects: [slit] });
  const first = await review([black.id, white.id, cart.id, crate.id]);
  assert.equal(asked.length, 1, "one review for every candidate");
  // The colour twins share close-ups; the failed crate is never rendered.
  assert.deepEqual(views, ["review", "contacts", "review", "review", "contacts"]);
  assert.deepEqual(
    first.reviews.map((item) => item.modelId),
    [black.id, white.id, cart.id, crate.id],
  );
  assert.deepEqual(
    asked[0]!.candidates.map(({ name, twinOf }) => [name, twinOf]),
    [
      ["Bishop – Black", undefined],
      ["Bishop – White", "Bishop – Black"],
      ["Cart", undefined],
    ],
  );
  assert.equal(first.of[crate.id]!.verdict, "revise");
  assert.equal(first.of[crate.id]!.reviewer, checksReviewer);
  assert.equal(first.of[crate.id]!.checks?.status, "fail");
  assert.match(first.of[crate.id]!.next!, /automatic checks failed/);
  assert.deepEqual(first.of[white.id]!.defects, [slit]);
  assert.deepEqual(getPack(pack.id).models[1]!.reviews?.[0]?.defects, [slit]);
  // A model without a verdict yet goes on waiting for one.
  assert.equal(first.of[cart.id]!.awaiting, "review-1");
  assert.match(first.of[cart.id]!.next!, /submit_review/);
  assert.ok(getPack(pack.id).models.every(({ status }) => status === "in-progress"));
  assert.deepEqual(
    first.images.map((image) => image.label),
    [
      "Review sheet: Bishop – Black",
      "Close-ups: Bishop – Black",
      "Review sheet: Bishop – White",
      "Review sheet: Cart",
      "Close-ups: Cart",
    ],
  );
  assert.equal(first.images[2]!.modelId, white.id);

  // Nothing changed: every verdict is carried over, with no renders and nobody asked.
  views.length = 0;
  const again = (await review([black.id, white.id])).of;
  assert.equal(asked.length, 1);
  assert.deepEqual(views, []);
  assert.equal(again[white.id]!.carriedOver, true);
  assert.equal(again[white.id]!.verdict, "revise");
  assert.deepEqual(again[white.id]!.defects, [slit]);
  assert.match(again[white.id]!.next!, /Carried over/);

  // A changed brief is judged again; the unchanged sibling is not.
  updateModel(pack.id, white.id, { brief: "A white bishop with a deep mitre slit." });
  bench.answer = () => ({ verdict: "ready", previous: [{ finding: 1, status: "fixed" }] });
  const third = (await review([black.id, white.id])).of;
  assert.deepEqual(
    asked[1]!.candidates.map(({ id, findings }) => [id, findings]),
    [[white.id, [slit]]],
  );
  assert.equal(third[black.id]!.carriedOver, true);
  assert.equal(third[white.id]!.carriedOver, undefined);
  assert.equal(third[white.id]!.status, "ready");
  assert.deepEqual(views, ["review", "contacts"], "without its twin it has close-ups of its own");

  // An approval stands until the scope changes.
  const approved = (await review([white.id])).of;
  assert.equal(asked.length, 2);
  assert.equal(approved[white.id]!.carriedOver, true);
  assert.equal(approved[white.id]!.status, "ready");
  const other = (await review([white.id], { scope: "Made the bishops taller." })).of;
  assert.equal(asked.length, 3);
  assert.equal(other[white.id]!.carriedOver, undefined);

  // Blockout reviews keep the status and render only the sheet.
  views.length = 0;
  const blockout = (await review([cart.id], { mode: "blockout" })).of;
  assert.deepEqual(views, ["review"]);
  assert.equal(blockout[cart.id]!.status, undefined);
  assert.equal(getPack(pack.id).models[2]!.status, "in-progress");

  // Tagged as characters, the same models are judged again, each with a portrait of its own.
  for (const model of [black, white]) updateModel(pack.id, model.id, { tags: ["character"] });
  views.length = 0;
  bench.answer = ({ id }) => ({ verdict: "ready", ...(id !== cart.id && { face: cleanFace }) });
  const mixed = await review([black.id, white.id, cart.id]);
  assert.deepEqual(views.join(" ").split(/ (?=review)/), [
    // One line for each model.
    "review contacts portrait",
    "review portrait",
    "review contacts",
  ]);
  assert.ok(mixed.reviews.every(({ verdict }) => verdict === "ready"));
  views.length = 0;
  await review([white.id], { mode: "blockout" });
  assert.deepEqual(views, ["review"]);
});

test("a verdict on a portrait needs every feature of the face", async (t) => {
  const bench = reviewBench(t);
  const pack = createPack("Faces");
  const model = addModel(pack.id, "Guard", "A guard.");
  addRevision(pack.id, model.id, fixture("lantern.glb"), "blender", "Create");
  updateModel(pack.id, model.id, { tags: ["character"] });
  for (const face of [undefined, { ...cleanFace, brow: "hidden: " }, { ...cleanFace, brow: "" }]) {
    bench.answer = () => ({ verdict: "ready", face });
    await assert.rejects(bench.one(pack.id, model.id), /Guard has a portrait/);
    assert.equal(getPack(pack.id).models[0]!.status, "in-progress");
  }
});
