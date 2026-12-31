import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import arrange, { arrangementSchema } from "../src/engine/tools/arrange_playground.ts";
import { addModel, addRevision, createPack, getPack, sceneFit } from "../src/main/store.ts";
import { localMatrix, type GlbDocument } from "../src/shared/glb-complexity.ts";
import { posedDocument } from "../src/shared/glb-pose.ts";
import { parseGlb, writeGlb } from "../src/shared/glb.ts";
import { planStorePack } from "../src/shared/store-pack.ts";

const critter = fs.readFileSync(new URL("../fixtures/jointed-critter.glb", import.meta.url));

test("a pose puts every node where three.js plays the clip to", async () => {
  const { document, binary } = parseGlb(critter);
  const gltf = await new GLTFLoader().parseAsync(
    critter.buffer.slice(critter.byteOffset, critter.byteOffset + critter.length),
    "",
  );
  let turned = 0;
  for (const clip of gltf.animations)
    for (const seconds of [0, 0.13, 0.5, 99]) {
      const mixer = new THREE.AnimationMixer(gltf.scene);
      const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.setTime(Math.min(seconds, clip.duration));
      const posed = posedDocument(document as GlbDocument, binary, { clip: clip.name, seconds })!;
      for (const node of posed.nodes!) {
        const object = gltf.scene.getObjectByName(
          THREE.PropertyBinding.sanitizeNodeName(node.name!),
        )!;
        object.updateMatrix();
        localMatrix(node).forEach((value, i) =>
          assert.ok(
            Math.abs(value - object.matrix.elements[i]!) < 1e-5,
            `${clip.name} ${node.name}`,
          ),
        );
        turned += object.quaternion.w < 0.999 ? 1 : 0;
      }
      mixer.stopAllAction();
    }
  assert.ok(turned > 5);
  assert.equal(
    posedDocument(document as GlbDocument, binary, { clip: "fly", seconds: 0 }),
    undefined,
  );
});

test("a scene object holds a pose, and what is attached to it goes along", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-pose-"));
  const previous = process.env.CATKIT_DATA_DIR;
  process.env.CATKIT_DATA_DIR = directory;
  t.after(() => {
    if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  // The critter carries a spot on its leg.
  const { document, binary } = parseGlb(critter);
  const doc = document as GlbDocument;
  const leg = doc.nodes!.find(({ name }) => name === "leg_l")!;
  leg.children = [...(leg.children ?? []), doc.nodes!.length];
  doc.nodes!.push({ name: "socket_foot", translation: [0, -0.2, 0] });
  const pack = createPack("Poses");
  const animal = addModel(pack.id, "Critter").id;
  const bell = addModel(pack.id, "Bell").id;
  const crate = Buffer.from(writeGlb({ nodes: [] }));
  addRevision(pack.id, animal, Buffer.from(writeGlb(doc, binary)), "sample", "First");
  addRevision(pack.id, bell, crate, "sample", "First");
  const edit = (input: object) =>
    arrange.execute!(arrangementSchema.parse({ packId: pack.id, ...input }), {} as never);
  const scene = () => getPack(pack.id).scenes[0]!;
  await edit({ additions: [{ modelId: animal, position: [1, 0, 0] }] });
  const objectId = scene().objects[0]!.id;
  assert.equal("pose" in scene().objects[0]!, false);
  await edit({
    additions: [{ modelId: bell, attach: { to: objectId, spot: "socket_foot" } }],
  });
  const rest = scene().objects[1]!.position;

  await edit({ updates: [{ objectId, pose: { clip: "Walk", seconds: 0.3 } }] });
  assert.deepEqual(scene().objects[0]!.pose, { clip: "walk", seconds: 0.3 });
  const held = scene().objects[1]!;
  assert.notDeepEqual(held.position, rest);
  assert.equal(held.attached!.to, objectId);
  assert.equal(sceneFit(getPack(pack.id), scene()).count, 0);
  // Moving the figure takes the piece along without bringing it back to rest.
  await edit({ updates: [{ objectId, position: [2, 0, 0] }] });
  assert.ok(Math.abs(scene().objects[1]!.position[0] - held.position[0] - 1) < 1e-9);
  await edit({ duplicates: [{ objectId, position: [4, 0, 0] }] });
  assert.deepEqual(scene().objects[2]!.pose, { clip: "walk", seconds: 0.3 });

  await edit({ updates: [{ objectId, pose: { clip: "die", seconds: 99 } }] });
  assert.ok(scene().objects[0]!.pose!.seconds < 10, "no later than the clip's end");
  await assert.rejects(
    async () => edit({ updates: [{ objectId, pose: { clip: "fly" } }] }),
    /no clip "fly"\. Its clips: .*walk \(/,
  );
  await assert.rejects(
    async () => edit({ additions: [{ modelId: bell, position: [0, 0, 0], pose: { clip: "a" } }] }),
    /Its clips: none/,
  );

  const [listed] = planStorePack(getPack(pack.id), { wip: true }).scene!.settings.objects!;
  assert.equal(listed!.pose!.clip, "die");

  addRevision(pack.id, animal, crate, "sample", "Without clips");
  assert.match(sceneFit(getPack(pack.id), scene()).issues.join(), /posed by its clip die, which/);
  await edit({ updates: [{ objectId, pose: null }] });
  assert.equal("pose" in scene().objects[0]!, false);
});
