import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { encodePng } from "../../agent/lib/image-limits.ts";
import { testEngine } from "../../tests/fake-worker.ts";
import { fbxRecord } from "../main/fbx-copies.ts";
import { addModel, addRevision, createPack, getPack, packFile, updatePack } from "../main/store.ts";
import { fbxCopyPath, fbxRecordPath } from "../shared/store-pack.ts";
import { createRenderer } from "./renderer.ts";

test("a failed or cancelled release names the preview and says why it stopped", async (t) => {
  const renderer = createRenderer();
  const { fails, ok, running, call, userData } = testEngine(t, { renderer });
  const { id: packId } = createPack("Night market");
  updatePack(packId, { license: "CC0" });
  const model = addModel(packId, "Lantern");
  const glb = fs.readFileSync(new URL("../../fixtures/lantern.glb", import.meta.url));
  const pack = addRevision(packId, model.id, glb, "blender", "First");
  const file = packFile(packId, pack.models[0]!.revisions[0]!.path);
  const fbx = Buffer.from("FBX");
  fs.writeFileSync(fbxCopyPath(file), fbx);
  fs.writeFileSync(fbxRecordPath(file), fbxRecord(glb, fbx));
  const input = { packId, wip: true, models: [model.id], to: path.join(userData, "out.zip") };

  renderer.turnaround = async () => {
    throw new Error("The renderer didn't answer within two minutes, so it was stopped.");
  };
  const failed = await fails("build_release", input);
  assert.match(failed.message, /Preview for Lantern: .*two minutes/);

  const started = Promise.withResolvers<void>();
  renderer.turnaround = async (_pack, _model, _revision, signal) => {
    started.resolve();
    return new Promise((_, reject) =>
      signal!.addEventListener("abort", () => reject(signal!.reason)),
    );
  };
  const { jobId } = running(await call("build_release", { ...input, waitSeconds: 0 }));
  await started.promise;
  await ok("cancel_job", { jobId });
  const stopped = await fails("get_job", { jobId });
  assert.equal(stopped.code, "cancelled");
  assert.match(stopped.message, /Preview for Lantern: .*cancel_job/);
  assert.equal(fs.existsSync(input.to), false);
});

test("a release without FBX honours the pack setting and one-off overrides", async (t) => {
  const renderer = createRenderer();
  renderer.turnaround = async () => encodePng(new Uint8Array(16), { width: 2, height: 2 });
  const { ok, userData } = testEngine(t, { renderer });
  const { id: packId } = createPack("Market");
  const model = addModel(packId, "Critter");
  const glb = fs.readFileSync(new URL("../../fixtures/jointed-critter.glb", import.meta.url));
  const pack = addRevision(packId, model.id, glb, "blender", "First");
  const file = packFile(packId, pack.models[0]!.revisions[0]!.path);
  const input = {
    packId,
    wip: true,
    models: [model.id],
    to: path.join(userData, "out.zip"),
    overwrite: true,
  };
  await ok("update_pack", { packId, license: "CC0" });
  const omitted = await ok("build_release", { ...input, fbx: false, rebuild: true });
  assert.deepEqual(omitted.fbx, { made: 0, reused: 0, omitted: 1 });
  assert.equal(fs.existsSync(fbxCopyPath(file)), false);
  assert.equal(getPack(packId).releaseFbx, undefined);
  const zip = unzipSync(fs.readFileSync(input.to));
  assert.ok(zip["GLB/critter.glb"] && zip["Previews/critter.png"]);
  assert.ok(!Object.keys(zip).some((name) => name.startsWith("FBX/")));
  const manifest = JSON.parse(strFromU8(zip["manifest.json"]!));
  assert.equal(manifest.hasFbx, false);
  assert.doesNotMatch(JSON.stringify(manifest), /FBX\//);
  const readme = strFromU8(zip["README.txt"]!);
  assert.match(readme, /no FBX copies/);
  assert.doesNotMatch(readme.replace("no FBX copies", ""), /FBX/);

  await ok("update_pack", { packId, releaseFbx: false });
  const fbx = Buffer.from("FBX");
  fs.writeFileSync(fbxCopyPath(file), fbx);
  fs.writeFileSync(fbxRecordPath(file), fbxRecord(glb, fbx));
  assert.deepEqual((await ok("build_release", input)).fbx, omitted.fbx);
  assert.deepEqual((await ok("build_release", { ...input, fbx: true })).fbx, {
    made: 0,
    reused: 1,
  });
  assert.equal(getPack(packId).releaseFbx, false);
  assert.equal(strFromU8(unzipSync(fs.readFileSync(input.to))["FBX/critter.fbx"]!), "FBX");
});

test("model export and a release write the same FBX without Blender", async (t) => {
  const renderer = createRenderer();
  renderer.turnaround = async () => encodePng(new Uint8Array(16), { width: 2, height: 2 });
  const { ok, userData } = testEngine(t, { renderer });
  const before = process.env.CATKIT_BLENDER;
  process.env.CATKIT_BLENDER = path.join(userData, "missing-blender");
  t.after(() => {
    if (before === undefined) delete process.env.CATKIT_BLENDER;
    else process.env.CATKIT_BLENDER = before;
  });
  const { id: packId } = createPack("Market");
  const { id } = addModel(packId, "Critter");
  const glb = fs.readFileSync(new URL("../../fixtures/jointed-critter.glb", import.meta.url));
  addRevision(packId, id, glb, "import", "First");
  await ok("update_pack", { packId, license: "CC0" });
  const input = { packId, models: [id] };
  const file = path.join(userData, "export.fbx");
  await ok("export_models", { ...input, to: file, format: "fbx" });
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.subarray(0, 18).toString(), "Kaydara FBX Binary");
  const request = { ...input, wip: true, to: path.join(userData, "models.zip"), overwrite: true };
  assert.deepEqual((await ok("build_release", request)).fbx, { made: 1, reused: 0 });
  const zip = unzipSync(fs.readFileSync(request.to));
  assert.deepEqual(Buffer.from(zip["FBX/critter.fbx"]!), bytes);
  assert.deepEqual((await ok("build_release", request)).fbx, { made: 0, reused: 1 });
});
