import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { addModel, addRevision, createPack, getPack, packFile } from "../src/main/store.ts";
import type { Pack } from "../src/shared/pack.ts";
import { testEngine } from "./test-engine.ts";

const lantern = fs.readFileSync(path.join(import.meta.dirname, "../fixtures/lantern.glb"));

test("an agent edits a scene with fields of a newer CatKit, but may not misspell its own", async (t) => {
  const { ok, fails } = testEngine(t);
  const { id: packId } = createPack("Market");
  const { id: modelId } = addModel(packId, "Lantern");
  addRevision(packId, modelId, lantern, "import", "First");
  const file = packFile(packId, "pack.json");
  const pack = JSON.parse(fs.readFileSync(file, "utf8")) as Pack;
  const later = { fromLater: true };
  const objectId = crypto.randomUUID();
  Object.assign(pack.scenes[0]!, {
    environment: { fogDensity: 0.01, ...later },
    postprocessing: { enabled: true, ...later },
    objects: [
      {
        id: objectId,
        modelId,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: 1,
        colors: { Glass: { color: "#ff0000", ...later } },
        pose: { clip: "Swing", seconds: 1, ...later },
      },
    ],
  });
  fs.writeFileSync(`${file}.new`, JSON.stringify(pack));
  fs.renameSync(`${file}.new`, file);
  await ok("arrange_playground", {
    packId,
    environment: { fogDensity: 0.02 },
    updates: [{ objectId, position: [1, 0, 0] }],
  });
  const [scene] = getPack(packId).scenes;
  assert.deepEqual(scene!.environment, { fogDensity: 0.02, ...later });
  assert.deepEqual(scene!.objects[0]!.position, [1, 0, 0]);
  assert.equal(JSON.stringify(scene).split("fromLater").length - 1, 4);

  for (const change of [
    { environment: { fogDensty: 0.03 } },
    { postprocessing: { bloom: 1 } },
    { updates: [{ objectId, pose: { clip: "Swing", second: 2 } }] },
    { updates: [{ objectId, colors: { Glass: { color: "#00ff00", shadw: "#000000" } } }] },
  ])
    assert.match(
      (await fails("arrange_playground", { packId, ...change })).message,
      /fogDensty|bloom|second|shadw/,
    );
});
