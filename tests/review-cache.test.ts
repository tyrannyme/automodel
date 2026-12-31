import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { briefKey, currentReview, reviewKey } from "../src/engine/lib/ready-review.ts";
import {
  addModel,
  addModelReference,
  addReference,
  addRevision,
  createPack,
  getPack,
  savePackModule,
  updateModel,
  updateModelReference,
  updatePack,
  updateReference,
} from "../src/main/store.ts";
import { png, reviewBench } from "./reviewer.ts";

test("review cache follows mutable style/reference inputs, not bookkeeping", async (t) => {
  const bench = reviewBench(t);
  const { directory } = bench;
  const pack = createPack("Cache");
  const model = addModel(pack.id, "Chest", "A closed chest.");
  addRevision(
    pack.id,
    model.id,
    fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url)),
    "blender",
    "Create",
  );
  addModelReference(pack.id, model.id, "Sketch", png, "image/png");
  addReference(pack.id, "Style", png, "image/png");
  const initial = getPack(pack.id);
  const reference = initial.models[0]!.references[0]!;
  const packReference = initial.references[0]!;
  const keys = () => {
    const pack = getPack(initial.id);
    const model = pack.models[0]!;
    return [reviewKey(model, { pack }), briefKey(model, { pack })];
  };
  const review = async (expectedCalls: number, cached: boolean) => {
    const result = await bench.review(pack.id, [model.id], { mode: "blockout" });
    assert.equal(result.reviews[0]!.verdict, "ready");
    assert.equal(Boolean(result.reviews[0]!.carriedOver), cached);
    assert.equal(bench.asked.length, expectedCalls);
  };
  await review(1, false);
  await review(1, true);
  updateModel(pack.id, model.id, { status: "ready" });
  updatePack(pack.id, { name: "Renamed pack" });
  await review(1, true);
  let before = keys();
  updateModelReference(pack.id, model.id, reference.id, { note: "The lid must be open." });
  assert.ok(
    keys().every((key, index) => key !== before[index]),
    "also invalidate translation-only approval",
  );
  await review(2, false);
  await review(2, true);
  before = keys();
  updatePack(pack.id, { styleNotes: "Use saturated painted colours." });
  assert.ok(keys().every((key, index) => key !== before[index]));
  await review(3, false);
  await review(3, true);
  updateReference(pack.id, packReference.id, { note: "Use this palette." });
  await review(4, false);
  // Same reference ID and path, different actual bytes.
  const imagePath = path.join(directory, "packs", pack.id, reference.path);
  fs.appendFileSync(imagePath, Buffer.from([0]));
  await review(5, false);
  await review(5, true);
  fs.rmSync(imagePath);
  await review(6, false);
  await review(6, true);
  fs.writeFileSync(imagePath, Buffer.from(png, "base64"));
  await review(7, false);

  const current = getPack(pack.id);
  const candidate = current.models[0]!;
  const context = { pack: current };
  assert.notEqual(
    reviewKey(candidate, context),
    reviewKey(candidate, { ...context, scope: "Check the lid" }),
  );
  const legacy = structuredClone(candidate);
  legacy.reviews![legacy.reviews!.length - 1]!.key = "a".repeat(16);
  assert.equal(currentReview(legacy, "blockout", context), undefined);
  const anchor = addModel(pack.id, "Lantern", "A painted lantern.");
  addRevision(
    pack.id,
    anchor.id,
    fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url)),
    "blender",
    "Create anchor",
  );
  updateModel(pack.id, model.id, { brief: "A chest that matches Lantern." });
  const unapproved = keys();
  updateModel(pack.id, anchor.id, { status: "ready" });
  const approved = keys();
  assert.ok(
    approved.every((key, index) => key !== unapproved[index]),
    "approving a named style anchor changes its authority",
  );
  updateModel(pack.id, anchor.id, { status: "in-progress" });
  assert.deepEqual(keys(), unapproved, "revoking anchor approval invalidates the approved context");
  const anchorBefore = keys();
  addRevision(
    pack.id,
    anchor.id,
    fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url)),
    "blender",
    "Revise anchor",
  );
  assert.ok(
    keys().every((key, index) => key !== anchorBefore[index]),
    "named style anchor revisions invalidate cached approval",
  );
  // Shared imported modules are also a family, even without matching names.
  const modular = addModel(pack.id, "Cup", "A cup.");
  const moduleAnchor = addModel(pack.id, "Bowl", "A bowl.");
  const modules = { vessel: savePackModule(pack.id, "vessel", "RADIUS = 1\n").path };
  const glb = fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url));
  addRevision(pack.id, modular.id, glb, "blender", "Create", { modules });
  addRevision(pack.id, moduleAnchor.id, glb, "blender", "Create", { modules });
  const moduleKey = () => {
    const pack = getPack(initial.id);
    return reviewKey(
      pack.models.find((item) => item.id === modular.id)!,
      { pack },
    );
  };
  const moduleBefore = moduleKey();
  updateModel(pack.id, moduleAnchor.id, { status: "ready" });
  const moduleApproved = moduleKey();
  assert.notEqual(moduleApproved, moduleBefore, "approved shared-module sibling is a style anchor");
  const nextModules = { vessel: savePackModule(pack.id, "vessel", "RADIUS = 2\n").path };
  addRevision(pack.id, moduleAnchor.id, glb, "blender", "New module", { modules: nextModules });
  assert.notEqual(
    moduleKey(),
    moduleApproved,
    "shared-module sibling revisions invalidate approval",
  );
  updateModel(pack.id, moduleAnchor.id, { status: "in-progress" });
  assert.equal(moduleKey(), moduleBefore, "revoked module sibling no longer sets the standard");
  assert.equal(
    reviewKey(candidate, context).length,
    64,
    "old 16-character keys cannot match the new policy",
  );

  const batchPack = createPack("Batch");
  const ids = ["Chest", "Desk"].map((name) => {
    const item = addModel(batchPack.id, name, "");
    addRevision(batchPack.id, item.id, glb, "blender", "Create");
    return item.id;
  });
  for (const name of ["Style", "Palette", "Wood", "Brass", "Lighting", "Unused"])
    addReference(batchPack.id, name, png, "image/png");
  const batch = await bench.review(batchPack.id, ids, { mode: "blockout" });
  assert.equal(batch.images.at(-1)?.label, "Reference: Lighting");
  const cached = () => {
    const pack = getPack(batchPack.id);
    return pack.models.map((item) => currentReview(item, "blockout", { pack })?.verdict);
  };
  const [lighting, unused] = getPack(batchPack.id).references.slice(4);
  updateReference(batchPack.id, unused!.id, { note: "Not shown" });
  assert.deepEqual(cached(), ["ready", "ready"]);
  updateReference(batchPack.id, lighting!.id, { note: "Use warmer light" });
  assert.deepEqual(cached(), [undefined, undefined]);
  updateReference(batchPack.id, lighting!.id, { note: "" });
  assert.deepEqual(cached(), ["ready", "ready"]);
  fs.appendFileSync(path.join(directory, "packs", batchPack.id, lighting!.path), Buffer.from([0]));
  assert.deepEqual(cached(), [undefined, undefined]);
});
