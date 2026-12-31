import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import jpeg from "jpeg-js";
import { glb, png } from "../../tests/glb-builder.ts";
import { madeWithPython } from "../../tests/python-model.ts";
import { box, broken, crossing, endless, moved } from "../../tests/scripts.ts";
import { changedFlesh, testEngine } from "../../tests/test-engine.ts";
import {
  addModel,
  createPack,
  getPack,
  readRevisionScript,
  readRevisionVoxBytes,
} from "../main/store.ts";
import { convertModelFile } from "../main/model-convert.ts";
import { planStorePack } from "../shared/store-pack.ts";
import { measureChecks } from "./lib/model-preview.ts";

const python = `import bpy\nbpy.ops.mesh.primitive_cube_add(size=1)\n`;

function lantern(t: TestContext) {
  const made = testEngine(t);
  const packId = createPack("Market").id;
  const modelId = addModel(packId, "Lantern").id;
  const model = { packId, modelId };
  const build = (code = box()) => made.ok("create_model", { ...model, code, note: "First" });
  const refine = (input: object) => made.ok("refine_model", { ...model, note: "Next", ...input });
  const inspect = (view: string) => made.ok("inspect_model", { ...model, view });
  const revisions = () => getPack(packId).models[0]!.revisions;
  return { ...made, ...model, model, build, refine, inspect, revisions };
}

test("a build is checked and drawn by Flesh, every view of it", async (t) => {
  const { build, inspect } = lantern(t);
  const built = await build(crossing);
  assert.equal(built.checks.status, "pass");
  assert.equal(built.geometry.materialCount, 1);
  assert.equal("objects" in built.geometry, false);
  assert.equal((await inspect("review")).reviewLayout.panels.length, 5);
  for (const view of ["wireframe", "contacts", "portrait", "front"])
    assert.match((await inspect(view)).verification, /drawn by Flesh/);
});

test("a model's cutouts are measured in pictures that are JPEGs or stand beside the binary", async () => {
  const material = {
    name: "Leaf",
    alphaMode: "MASK",
    doubleSided: true,
    alphaCutoff: 0.7,
    pbrMetallicRoughness: { baseColorTexture: { index: 0 } },
  };
  const measured = (image: Buffer, type: string) =>
    measureChecks(
      Buffer.from(
        glb({
          asset: { version: "2.0" },
          images: [{ uri: `data:image/${type};base64,${image.toString("base64")}` }],
          textures: [{ source: 0 }],
          materials: [material],
        }),
      ),
    );
  const half = png(2, 1, Uint8Array.of(0, 255, 0, 150, 0, 255, 0, 255));
  const [cutout] = (await measured(half, "png")).cutouts!;
  assert.deepEqual([cutout!.name, cutout!.hidden, cutout!.shown], ["Leaf", 0.5, 0.5]);
  const { data } = jpeg.encode({ width: 8, height: 8, data: Buffer.alloc(256, 255) }, 90);
  assert.equal((await measured(data, "jpeg")).cutouts![0]!.shown, 1);
});

test("a picture that fails leaves the version it was for, and says why", async (t) => {
  const { build, refine, inspect, model, fails, revisions } = lantern(t);
  await build();
  changedFlesh(t, {
    picture: `export const picture = () => { throw new Error("a page is torn"); };`,
  });
  const refined = await refine({ edits: [{ oldText: "box(0.5", newText: "box(0.6" }] });
  assert.match(refined.previewError, /can't be drawn: a page is torn/);
  assert.equal(revisions().length, 2);
  const { message } = await fails("inspect_model", { ...model, view: "front" });
  assert.match(message, /can't be drawn: a page is torn/);
  delete process.env.CATKIT_FLESH;
  await inspect("front");
});

test("a model built from voxels is saved as a MagicaVoxel file too, which comes back the same", async (t) => {
  const { build, refine, ok, packId, modelId, revisions, userData } = lantern(t);
  const script = `import { voxels } from "flesh";
export default { Lamp: voxels([4, 6, 4], (g) => {
  g.box([0, 0, 0], [4, 1, 4], "#5a5f6b");
  g.box([1, 1, 1], [2, 4, 2], "#ffd91a");
}).stand() };
`;
  await build(script);
  await ok("export_models", { packId, models: [modelId], format: "vox", to: userData });
  const imported = await ok("import_models", {
    packId,
    files: [path.join(userData, "lantern.vox")],
  });
  const again = getPack(packId).models.find(({ id }) => id === imported.modelId)!;
  assert.deepEqual(
    readRevisionVoxBytes(packId, again.id, again.revisions[0]!.id),
    readRevisionVoxBytes(packId, getPack(packId).models[0]!.id, revisions()[0]!.id),
  );
  await refine({ edits: [] });
  assert.ok(revisions()[1]!.voxPath);
  await refine({ code: box(), rebuild: true });
  assert.equal(revisions()[2]!.voxPath, undefined);
});

test("close-ups show places that can be seen before those shut inside", async (t) => {
  const { build, inspect } = lantern(t);
  await build(`import { box } from "flesh";
export default {
  Chest: box(1, 1, 1).stand(),
  Gem: box(0.3, 0.3, 0.3).up(0.5),
  Ring: box(0.1, 0.5, 0.1).up(0.5),
  Lid: box(0.2, 0.2, 0.2).at(0.5, 0.5, 0),
};
`);
  const { panels } = (await inspect("contacts")).contactLayout;
  assert.ok(panels.length >= 2, JSON.stringify(panels));
  assert.ok(panels[0].parts.includes("Lid"), JSON.stringify(panels));
  assert.ok(panels.at(-1).parts.includes("Ring"), JSON.stringify(panels));
  assert.ok(panels[0].camera[0] > 0.5, "the camera stands outside");
});

/** A pack with a palette and a module. */
async function workshop(t: TestContext) {
  const made = lantern(t);
  const { ok, packId } = made;
  await ok("project_palette", {
    packId,
    palette: {
      name: "Market",
      colors: [
        { name: "Oak", color: "#9a6b42", shadow: "#6b4628" },
        { name: "Iron", color: "#4a4e57" },
      ],
    },
  });
  const code = "// Shared parts.\nexport const wide = 0.5;";
  await ok("pack_module", { packId, name: "parts", code });
  return made;
}

const palette = 'import { palette } from "pack";\nconsole.log(JSON.stringify(palette));\n';
const parts = 'import { wide } from "parts";\n';

test("a script builds, changes and answers with the pack's colours and modules", async (t) => {
  const { ok, build, refine, model, packId, revisions } = await workshop(t);
  const code = palette + parts + box().replace("0.5", "wide");
  const built = await build(code);
  assert.deepEqual(JSON.parse(built.geometry.printed), {
    Oak: "#9a6b42",
    "Oak shadow": "#6b4628",
    Iron: "#4a4e57",
  });
  const [first] = revisions();
  assert.equal(first!.source, "flesh");
  assert.match(first!.scriptPath!, /\.ts$/);
  assert.match(first!.modules!.parts!, /^modules\/parts\/[0-9a-f]{12}\.ts$/);
  const edited = await refine({ edits: [{ oldText: "wide, 0.5", newText: "wide, 0.6" }] });
  assert.equal(edited.scriptBase, "empty");
  assert.equal(edited.editedRevisionId, first!.id);
  assert.match(readRevisionScript(packId, model.modelId, edited.revisionId), /wide, 0\.6/);
  // A changed module makes it outdated, and one call builds it again.
  await ok("pack_module", { packId, name: "parts", code: "export const wide = 0.8;" });
  assert.equal((await ok("build_models", { packId, module: "parts", preview: false })).built, 1);
  const asked = await ok("query_model", {
    ...model,
    code: `import { model } from "flesh";\nimport saved from "model";\n${parts}console.log(wide, Object.keys(saved));`,
  });
  assert.match(asked.printed, /0\.8 .*Body/);
  assert.equal(revisions().length, 3);
});

test("what a refinement can't take is said, and nothing is saved", async (t) => {
  const { build, model, fails, revisions } = lantern(t);
  await build();
  const refused = async (input: object, says: RegExp) =>
    assert.match((await fails("refine_model", { ...model, note: "x", ...input })).message, says);
  const edits = [{ oldText: "box(0.5", newText: "box(0.6" }];
  await refused({ code: box(), edits }, /exactly one of edits or code/);
  await refused({}, /exactly one of edits or code/);
  await refused({ edits, rebuild: true }, /rebuild applies to code/);
  await refused(
    { edits: [{ oldText: "missing", newText: "" }] },
    /Edit 1 of 1: oldText was not found/,
  );
  await refused({ code: box() }, /the script is the model/);
  await refused({ edits: [{ oldText: "export", newText: "wood;\nexport" }] }, /no wood on its own/);
  assert.equal(revisions().length, 1);
});

test("a finished file is changed by a script that gets it, and edits run on the same file", async (t) => {
  const { ok, fails, library, packId } = await workshop(t);
  const file = path.join(library, "cart.glb");
  fs.copyFileSync(new URL("../../fixtures/lantern.glb", import.meta.url), file);
  await ok("import_models", { packId, files: [file] });
  const model = () => getPack(packId).models.find(({ name }) => /cart/i.test(name))!;
  const refine = (input: object) =>
    ok("refine_model", { packId, modelId: model().id, note: "x", ...input });
  const edits = [{ oldText: "{}", newText: "{ parts: {} }" }];
  const unscripted = { packId, modelId: model().id, note: "x", edits };
  assert.match((await fails("refine_model", unscripted)).message, /no editable script/);
  const changed = await refine({ code: moved });
  assert.equal(changed.scriptBase, "parent");
  const [first, second] = model().revisions;
  assert.deepEqual([second!.source, second!.parentRevisionId], ["flesh", first!.id]);
  const edited = await refine({ edits });
  assert.equal(edited.scriptBase, "parent");
  assert.equal(edited.parentRevisionId, first!.id);
  const anew = await refine({ code: box(), rebuild: true });
  assert.equal(anew.scriptBase, "empty");
});

test("a script says what is wrong, ends in time, and reaches no file or key", async (t) => {
  const { ok, fails, model } = await workshop(t);
  const create = (code: string, more = {}) =>
    fails("create_model", { ...model, code, note: "x", ...more });
  const wrong = await create(`console.log("so far");\n${broken}`);
  assert.match(wrong.message, /^Line \d: There is no wood[^]*\nBefore that it printed:\nso far/);
  assert.match(wrong.next!, /no revision was saved/);
  assert.equal((await create(endless, { timeoutSeconds: 1 })).code, "script_timeout");
  assert.match((await create(`import fs from "node:fs";\n${box()}`)).message, /node:fs/);
  // Flesh takes files and keys away from a script. Its process has none to begin with.
  process.env.CATKIT_TEST_KEY = "secret";
  t.after(() => delete process.env.CATKIT_TEST_KEY);
  changedFlesh(t, {
    job: `import fs from "node:fs";
import { job as run } from "./real-job.ts";
export { given } from "./real-job.ts";
const tries = (work) => { try { work(); return "open"; } catch (error) { return error.code; } };
export async function job(asked) {
  const printed = JSON.stringify([
    tries(() => fs.readFileSync(process.execPath)),
    tries(() => fs.writeFileSync(new URL("./job.ts", import.meta.url), "")),
    Object.keys(process.env),
  ]);
  return { ...(await run(asked)), printed };
}`,
  });
  const made = await ok("create_model", { ...model, code: box(), note: "x" });
  const [read, write, names] = JSON.parse(made.geometry.printed);
  assert.deepEqual([read, write], ["ERR_ACCESS_DENIED", "ERR_ACCESS_DENIED"]);
  assert.ok(!names.includes("CATKIT_TEST_KEY") && !names.includes("HOME"));
});

test("a script finds its pictures by name, by ID and in their order", async (t) => {
  const { ok, fails, build, model, packId, userData } = lantern(t);
  await build();
  const files = [
    ["side", 1],
    ["front", 2],
  ].map(([name, width]) => {
    const file = path.join(userData, `${name}.png`);
    fs.writeFileSync(
      file,
      png(width as number, 1, new Uint8Array((width as number) * 4).fill(255)),
    );
    return file;
  });
  const { references } = await ok("add_references", { packId, files });
  const referenceIds = references.map((added: { referenceId: string }) => added.referenceId);
  const ask = (asked: string) => ({
    ...model,
    referenceIds,
    note: "x",
    rebuild: true,
    code: box(0.5, `import { references } from "pack";\nconsole.log(${asked});\n`),
  });
  const widths = `JSON.stringify([references.front.width, references["${referenceIds[0]}"].width, Object.values(references).map((one) => one.width)])`;
  const made = await ok("refine_model", ask(widths));
  assert.deepEqual(JSON.parse(made.geometry.printed), [2, 1, [1, 2]]);
  const { message } = await fails("refine_model", ask("references.back.width"));
  assert.match(message, /no picture "back" in references\. There is "Side" \(.*"Front" \(/);
});

test("a model names the Poly Haven textures its script was given", async (t) => {
  const { ok, build, refine, packId, userData, revisions } = lantern(t);
  const folder = path.join(userData, "polyhaven", "textures", "wood_planks", "1k");
  fs.mkdirSync(folder, { recursive: true });
  const planks = {
    id: "wood_planks",
    name: "Wood Planks",
    type: "textures",
    url: "https://polyhaven.com/a/wood_planks",
    authors: ["Amal Kumar"],
    license: "CC0-1.0",
    resolution: "1k",
  };
  const maps = { diffuse: "diffuse.png", arm: "arm.png" };
  fs.writeFileSync(path.join(folder, "asset.json"), JSON.stringify({ ...planks, maps }));
  const files = ["diffuse.png", "arm.png", "mine.png"].map((name) => path.join(folder, name));
  for (const file of files) fs.writeFileSync(file, png(1, 1, new Uint8Array(4).fill(255)));
  const { references } = await ok("add_references", { packId, files });
  const [diffuse, arm, mine] = references.map((one: { referenceId: string }) => one.referenceId);
  await build();
  await refine({ code: box(), rebuild: true, referenceIds: [mine] });
  await refine({ code: box(), rebuild: true, referenceIds: [diffuse, arm] });
  await refine({ edits: [{ oldText: "box(0.5", newText: "box(0.6" }] });
  assert.deepEqual(
    revisions().map(({ polyhaven }) => polyhaven),
    [undefined, undefined, [planks], [planks]],
  );
  const { pieces } = planStorePack(getPack(packId), { wip: true });
  assert.deepEqual(pieces[0]!.polyhaven, [planks]);
});

test("an export for Unreal has a file per clip, and one for a model that stands still", async (t) => {
  const { ok, fails, build, packId, modelId, userData } = lantern(t);
  await build(`import { box, moving } from "flesh";
const turn = (to: number) => ({ leaf: { 0: {}, 1: { turn: [0, to, 0] } } });
export default moving(
  { post: box(0.1, 1, 0.1).stand(), leaf: box(0.5, 1, 0.05).stand().at(0.3, 0, 0).pivot(0, 0, 0) },
  { clips: { swing_open: turn(90), shut: turn(-90) } },
);
`);
  const to = path.join(userData, "out");
  const wanted = { packId, models: [modelId], to, for: "unreal" };
  assert.match((await fails("export_models", wanted)).message, /Unreal's files are FBX/);
  const { files } = await ok("export_models", { ...wanted, format: "fbx" });
  assert.deepEqual(
    files.map((one: Record<string, string>) => [one.clip, path.basename(one.file!)]),
    [
      ["swing_open", "lantern-swing-open.fbx"],
      ["shut", "lantern-shut.fbx"],
    ],
  );
  const back = path.join(userData, "back.glb");
  for (const { clip, file } of files)
    assert.deepEqual((await convertModelFile(file, back, true)).clips, [clip]);
  const still = addModel(packId, "Stool").id;
  await ok("create_model", { packId, modelId: still, code: box(), note: "First" });
  await ok("export_models", { ...wanted, models: [still], format: "fbx" });
  assert.ok(fs.existsSync(path.join(to, "stool.fbx")));
});

test("a Python script is refused wherever one is sent, with how to go on", async (t) => {
  const { build, fails, model, packId, revisions } = lantern(t);
  const refused = async (name: string, input: object) => {
    const error = await fails(name, { ...model, note: "x", code: python, ...input });
    assert.equal(error.code, "bad_input", name);
    assert.match(error.message, /is Python, which CatKit doesn't run/, name);
    assert.match(error.next!, /import model from "model".*moving\(model.*rebuild: true/, name);
  };
  await refused("create_model", {});
  await build();
  await refused("refine_model", {});
  await refused("refine_model", { rebuild: true });
  const module = await fails("pack_module", { packId, name: "parts", code: python });
  assert.match(module.message, /This module is Python/);
  const { message } = await fails("query_model", { ...model, code: "print(1)" });
  assert.match(message, /Python/);
  assert.equal(revisions().length, 1);
});

test("a model made with Python keeps what it has, and changes with a script for Flesh", async (t) => {
  const { ok, fails, build, refine, inspect, model, packId, library, userData, revisions } =
    lantern(t);
  await build();
  const script = `from parts import body\n${python}`;
  const modules = { parts: "def body(): pass\n" };
  madeWithPython(library, packId, model.modelId, { script, blend: "BLENDER scene", modules });

  assert.equal((await ok("pack_context", model)).model.sourceScripts[0].script, script);
  assert.equal((await ok("pack_context", { packId, module: "parts" })).module.code, modules.parts);
  await inspect("review");
  const to = path.join(userData, "out");
  for (const format of ["glb", "blend", "fbx"])
    await ok("export_models", { packId, models: [model.modelId], to, format });
  assert.equal(fs.readFileSync(path.join(to, "lantern.blend"), "utf8"), "BLENDER scene");

  const input = { ...model, note: "x", edits: [{ oldText: "size=1", newText: "size=2" }] };
  assert.match((await fails("refine_model", input)).message, /The script of Lantern is Python/);
  const taken = await fails("pack_module", { packId, name: "parts", code: "export const a = 1;" });
  assert.match(taken.message, /Module parts is Python, which models made with it keep/);
  const wanted = await fails("refine_model", {
    ...model,
    note: "x",
    code: `import { body } from "parts";\n${moved}`,
  });
  assert.match(wanted.message, /The pack's module parts is Python\. Write what you need of it/);

  const changed = await refine({ code: moved });
  assert.equal(changed.scriptBase, "parent");
  // Other code replaces that script, and starts from the same file.
  const lower = `${moved.replace("{})", "{ parts: { Body: model.Body.scale(1, 0.5, 1) } })")}`;
  for (const _again of [1, 2]) {
    const next = await refine({ code: lower });
    assert.equal(next.parentRevisionId, revisions()[0]!.id);
    assert.equal(next.geometry.bounds.size[2], 0.25);
  }
  const [first, second] = revisions();
  assert.deepEqual([first!.source, second!.source], ["blender", "flesh"]);
  assert.match(first!.scriptPath!, /\.py$/);
  assert.match(second!.scriptPath!, /\.ts$/);
  assert.equal(second!.blendPath, undefined);
  await ok("edit_model", { ...model, selectedRevisionId: first!.id });
  assert.equal((await refine({ code: box(), rebuild: true })).scriptBase, "empty");
});
