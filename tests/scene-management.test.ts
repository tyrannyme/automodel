import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import manage from "../src/engine/tools/manage_playground_scene.ts";
import { createPack, getPack, setScene } from "../src/main/store.ts";

test("create, duplicate, and rename scenes keep independent saved previews", async () => {
  const previous = process.env.CATKIT_DATA_DIR;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-scenes-"));
  process.env.CATKIT_DATA_DIR = directory;
  try {
    const pack = createPack("Multiple previews");
    const original = pack.scenes[0]!;
    original.background = "slate";
    original.camera = [9, 7, 10];
    setScene(pack.id, original);

    const created = await manage.execute!(
      { action: "create", packId: pack.id, name: "Empty preview" },
      {} as never,
    );
    assert.ok("sceneId" in created);
    const empty = getPack(pack.id).scenes.find((scene) => scene.id === created.sceneId)!;
    assert.deepEqual(empty.objects, []);
    assert.equal(empty.background, "cream");
    assert.deepEqual(empty.camera, [5.5, 4.5, 7]);

    const duplicated = await manage.execute!(
      { action: "duplicate", packId: pack.id, sceneId: original.id, name: "Slate preview" },
      {} as never,
    );
    assert.ok("sceneId" in duplicated);
    const copy = getPack(pack.id).scenes.find((scene) => scene.id === duplicated.sceneId)!;
    assert.notEqual(copy.id, original.id);
    assert.equal(copy.background, "slate");
    assert.deepEqual(copy.camera, [9, 7, 10]);

    manage.execute!(
      { action: "rename", packId: pack.id, sceneId: copy.id, name: "Evening preview" },
      {} as never,
    );
    const saved = getPack(pack.id);
    assert.equal(saved.scenes.length, 3);
    assert.equal(saved.scenes.find((scene) => scene.id === copy.id)?.name, "Evening preview");
    assert.equal(saved.scenes.find((scene) => scene.id === original.id)?.name, "Playground");
    assert.throws(() =>
      manage.execute!(
        { action: "rename", packId: pack.id, sceneId: crypto.randomUUID(), name: "Missing" },
        {} as never,
      ),
    );
    assert.throws(() =>
      manage.execute!({ action: "create", packId: pack.id, name: "evening preview" }, {} as never),
    );
    assert.equal(getPack(pack.id).scenes.length, 3);
    // With several scenes a call must say which; a pack's only scene needs no naming.
    assert.throws(
      () => manage.execute!({ action: "rename", packId: pack.id, name: "Which" }, {} as never),
      /Say which scene to rename/,
    );
    const single = createPack("One scene");
    manage.execute!({ action: "rename", packId: single.id, name: "Harbour" }, {} as never);
    assert.equal(getPack(single.id).scenes[0]!.name, "Harbour");
  } finally {
    if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
