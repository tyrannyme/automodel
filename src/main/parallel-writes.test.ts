import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { addModel, addRevision, createPack, getPack } from "./store.ts";
import { packRemarks } from "./remarks.ts";

const storeUrl = new URL("./store.ts", import.meta.url).href;
const fixture = new URL("../../fixtures/lantern.glb", import.meta.url);

/**
 * Two processes write one pack at the same time, as the app and the engine do. Every write
 * must survive: revisions, remarks and objects added to one scene.
 */
test("two processes writing one pack at once keep each other's edits", async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-parallel-"));
  const previous = process.env.CATKIT_DATA_DIR;
  process.env.CATKIT_DATA_DIR = directory;
  try {
    const created = createPack("Stone Golems");
    const golem = addModel(created.id, "Golem").id;
    const wand = addModel(created.id, "Wand").id;
    const glb = fs.readFileSync(fixture);
    addRevision(created.id, golem, glb, "blender", "first");
    addRevision(created.id, wand, glb, "blender", "first");
    const sceneId = getPack(created.id).scenes[0]!.id;
    const rounds = 12;
    const writer = (modelId: string) => `
      import fs from 'node:fs';
      import { addRevision, updateScene } from ${JSON.stringify(storeUrl)};
      import { addRemark } from ${JSON.stringify(new URL("./remarks.ts", import.meta.url).href)};
      const glb = fs.readFileSync(new URL(${JSON.stringify(fixture.href)}));
      for (let round = 0; round < ${rounds}; round += 1) {
        addRemark(${JSON.stringify(created.id)}, { text: ${JSON.stringify(modelId)} });
        addRevision(${JSON.stringify(created.id)}, ${JSON.stringify(modelId)}, glb, 'blender', 'round ' + round);
        updateScene(${JSON.stringify(created.id)}, ${JSON.stringify(sceneId)}, (scene) => {
          scene.objects.push({
            id: crypto.randomUUID(), modelId: ${JSON.stringify(modelId)},
            position: [round, 0, 0], rotation: [0, 0, 0], scale: 1,
          });
          return { scene, result: undefined };
        });
      }
    `;
    const children = [writer(golem), writer(wand)].map((source) =>
      spawn(process.execPath, ["--input-type=module", "-e", source], {
        env: { ...process.env, CATKIT_DATA_DIR: directory },
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
    await Promise.all(
      children.map(async (child) => {
        let stderr = "";
        child.stderr!.on("data", (data) => (stderr += data));
        const [code] = await once(child, "exit");
        assert.equal(code, 0, stderr);
      }),
    );
    const pack = getPack(created.id);
    for (const modelId of [golem, wand]) {
      assert.equal(packRemarks(created.id).filter(({ text }) => text === modelId).length, rounds);
      assert.equal(pack.models.find((item) => item.id === modelId)!.revisions.length, rounds + 1);
      assert.equal(
        pack.scenes[0]!.objects.filter((object) => object.modelId === modelId).length,
        rounds,
      );
    }
  } finally {
    if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
