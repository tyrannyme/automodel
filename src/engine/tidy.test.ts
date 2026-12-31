import assert from "node:assert/strict";
import { test } from "node:test";
import { testEngine } from "../../tests/test-engine.ts";
import {
  addModels,
  addReference,
  createPack,
  editPack,
  getPack,
  packFile,
  setScene,
  updatePack,
} from "../main/store.ts";
import type { SceneObject } from "../shared/pack.ts";
import fs from "node:fs";

const onePixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function market(t: Parameters<typeof testEngine>[0]) {
  const engine = testEngine(t);
  const { id: packId } = createPack("Market");
  const [barrel, crate] = addModels(packId, [
    { name: "Barrel", brief: "A barrel" },
    { name: "Crate", brief: "A crate" },
  ]);
  const place = (modelId: string, more: Partial<SceneObject> = {}): SceneObject => ({
    id: crypto.randomUUID(),
    modelId,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: 1,
    ...more,
  });
  const base = place(barrel!.id, { groupId: "pile" });
  const held = place(crate!.id, { attached: { to: base.id, spot: "top" } });
  const scene = getPack(packId).scenes[0]!;
  setScene(packId, {
    ...scene,
    groups: [{ id: "pile", name: "Pile" }],
    objects: [base, held, place(crate!.id)],
  });
  addReference(packId, "Moodboard", onePixel, "image/png");
  return { ...engine, packId, barrel: barrel!, crate: crate!, sceneId: scene.id };
}

/** The pack without what every write changes. */
const content = (packId: string) => {
  const { updatedAt: _updatedAt, ...pack } = getPack(packId);
  return pack;
};

test("what is removed comes back as it was: copies, groups, attachments and references", async (t) => {
  const { ok, packId } = market(t);
  const before = content(packId);
  const { removed, undo } = await ok("remove_from_pack", {
    packId: "Market",
    modelIds: ["Barrel"],
    referenceIds: ["Moodboard"],
  });
  assert.deepEqual(removed, {
    models: 1,
    references: 1,
    copiesInScenes: 1,
    names: ["Barrel", "Moodboard"],
  });
  const without = getPack(packId);
  assert.equal(without.models.length, 1);
  assert.equal(without.scenes[0]!.objects.length, 2);
  assert.equal(without.scenes[0]!.groups, undefined);
  assert.ok(without.scenes[0]!.objects.every(({ attached }) => !attached));
  assert.ok(fs.existsSync(packFile(packId, before.references[0]!.path)));
  assert.match(undo, /^restore_removed \{ packId: /);
  assert.equal((await ok("restore_removed", { packId })).removalsLeft, 0);
  assert.deepEqual(content(packId), before);
});

test("a scene returns with its place in the showcase, without models that went since", async (t) => {
  const { ok, fails, packId, sceneId } = market(t);
  assert.match((await fails("remove_from_pack", { packId, sceneIds: [sceneId] })).message, /least/);
  await ok("manage_playground_scene", { packId, action: "create", name: "Second" });
  updatePack(packId, { showcaseSceneId: sceneId });
  const { undo } = await ok("remove_from_pack", { packId, sceneIds: [sceneId] });
  assert.equal(getPack(packId).showcaseSceneId, undefined);
  await ok("remove_from_pack", { packId, modelIds: ["Barrel"] });
  const removalId = /removalId: "([^"]+)"/.exec(undo)![1]!;
  await ok("restore_removed", { packId, removalId });
  const pack = getPack(packId);
  assert.equal(pack.showcaseSceneId, sceneId);
  assert.equal(pack.scenes.find(({ id }) => id === sceneId)!.objects.length, 2);
});

test("a removal that is refused changes nothing and leaves no record", async (t) => {
  const { fails, packId } = market(t);
  const before = content(packId);
  await fails("remove_from_pack", { packId });
  await fails("remove_from_pack", { packId, modelIds: ["Barrel"], captures: ["nothing.png"] });
  await fails("remove_from_pack", { packId, modelIds: ["Barrel", "Lamp"] });
  assert.deepEqual(content(packId), before);
  assert.match((await fails("restore_removed", { packId })).message, /Nothing was removed/);
});

test("references and captures take a new name, a note and the cover", async (t) => {
  const { ok, packId } = market(t);
  await ok("edit_reference", { packId, referenceId: "Moodboard", name: "Harbour", note: "Dusk" });
  const [reference] = getPack(packId).references;
  assert.deepEqual([reference!.name, reference!.note], ["Harbour", "Dusk"]);
  editPack(packId, (pack) => pack.captures.push("captures/a.png", "captures/b.png"));
  await ok("edit_capture", { packId, capture: "a.png", name: "Hero", cover: true });
  assert.equal(getPack(packId).coverCapture, "captures/a.png");
  const { removed } = await ok("remove_from_pack", { packId, captures: ["Hero"] });
  assert.equal(removed.captures, 1);
  assert.equal(getPack(packId).coverCapture, undefined);
  await ok("restore_removed", { packId });
  const pack = getPack(packId);
  assert.deepEqual(
    [pack.coverCapture, pack.captureNames],
    ["captures/a.png", { "captures/a.png": "Hero" }],
  );
  assert.deepEqual(pack.captures, ["captures/a.png", "captures/b.png"]);
});
