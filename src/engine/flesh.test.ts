import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test, type TestContext } from "node:test";
import jpeg from "jpeg-js";
import { glb, png } from "../../tests/glb-builder.ts";
import { measureBlenderChecks } from "./lib/blender-preview.ts";
import { testEngine } from "../../tests/fake-worker.ts";
import { addModel, createPack, getPack } from "../main/store.ts";

// The engine with Flesh itself, or beside a stand-in for it: a folder with the modules that
// `flesh/looks.ts` and `flesh/job.ts` load, whose `job` does what a script's text says.

const box = { low: [-0.5, 0, -0.5], high: [0.5, 1, 0.5] };
const modules = {
  prepare: `export const prepareGlb = (file) => file;`,
  read: `const part = { name: "Body", parts: [], shape: { bounds: ${JSON.stringify(box)}, mesh: { co: [], corners: [], layers: [] } } };
export const read = () => [part];
export const open = () => ({ parts: [part], skeletons: [] });
export const morphs = () => [];`,
  facts: `export const facts = () => ({ objects: [{ name: "Body", triangles: 12, degenerate: 0, min: [0, 0, 0], max: [1, 1, 1] }], materials: [], parts: 1, pairs: [{ parts: ["Body", "Lid"], distance: 0, crossing: true, at: [0, 0, 1], size: 0.1 }], bounds: { min: [0, 0, 0], max: [1, 1, 1] }, ms: 1 });`,
  picture: `export const picture = (_, { size, cameras }) => ({ width: size * cameras.length, height: size, rgb: new Uint8Array(size * size * cameras.length * 3) });`,
  png: `export const png = ({ width, height }) => new TextEncoder().encode(width + " x " + height);
export const unpng = () => { throw new Error("no picture"); };`,
  job: `import fs from "node:fs";
const tries = (work) => { try { work(); return "open"; } catch (error) { return error.code; } };
export async function job({ script, modules, palette, model, change }) {
  if (script.includes("hang")) while (true);
  if (script.includes("wrong")) throw Object.assign(new Error("Line 3: There is no cylinder. Write drum(radius, height)."), { printed: "so far" });
  const printed = script.includes("reach")
    ? JSON.stringify([tries(() => fs.readFileSync(process.execPath)), tries(() => fs.writeFileSync(new URL("./job.ts", import.meta.url), "")), Object.keys(process.env)])
    : JSON.stringify({ palette, asked: Boolean(model), change: change?.length });
  const used = Object.keys(modules).filter((name) => script.includes(name));
  if (model) return { printed, modules: used };
  return { glb: new Uint8Array(fs.readFileSync(new URL("./made.glb", import.meta.url))), report: { notes: ["Lid hangs in the air."], ideas: [] }, printed, modules: used };
}`,
};

/** A GLB that says Flesh made it. */
function madeGlb(): Buffer {
  const glb = fs.readFileSync(new URL("../../fixtures/lantern.glb", import.meta.url));
  const end = 20 + glb.readUInt32LE(12);
  const document = JSON.parse(glb.toString("utf8", 20, end));
  document.asset.generator = "flesh";
  let text = JSON.stringify(document);
  while (text.length % 4) text += " ";
  const head = Buffer.from(glb.subarray(0, 20));
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(20 + text.length + glb.length - end, 8);
  return Buffer.concat([head, Buffer.from(text), glb.subarray(end)]);
}

function standIn(t: TestContext, folder: string, change: Partial<typeof modules> = {}) {
  const at = path.join(folder, "flesh");
  fs.mkdirSync(path.join(at, "src", "ts"), { recursive: true });
  for (const [name, text] of Object.entries({ ...modules, ...change }))
    fs.writeFileSync(path.join(at, "src", "ts", `${name}.ts`), text);
  fs.writeFileSync(path.join(at, "src", "ts", "made.glb"), madeGlb());
  fs.writeFileSync(path.join(at, "flesh.wasm"), "");
  fs.mkdirSync(path.join(at, "docs"), { recursive: true });
  fs.writeFileSync(path.join(at, "docs", "guide.md"), "# Making models");
  process.env.CATKIT_FLESH = at;
  t.after(() => delete process.env.CATKIT_FLESH);
}

function lantern(t: TestContext) {
  const made = testEngine(t);
  const packId = createPack("Market").id;
  const modelId = addModel(packId, "Lantern").id;
  const build = () =>
    made.ok("blender_create_model", { packId, modelId, code: "box()", note: "First" });
  const inspect = (view: string) =>
    made.ok("blender_inspect_model", { packId, modelId, view, userPrompt: "Look" });
  return { ...made, packId, modelId, build, inspect };
}

test("a build is checked and drawn by Flesh, every view of it", async (t) => {
  const { build, inspect, blenders } = lantern(t);
  const built = await build();
  assert.equal(built.checks.status, "pass");
  const { length } = blenders.jobs;
  const review = await inspect("review");
  assert.equal(review.reviewLayout.panels.length, 5);
  for (const view of ["wireframe", "contacts", "portrait", "front"])
    assert.match((await inspect(view)).verification, /drawn by Flesh/);
  assert.equal(blenders.jobs.length, length);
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
    measureBlenderChecks(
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

test("what goes wrong in Flesh is said, and the build is kept", async (t) => {
  const { build, inspect, library, packId, modelId, fails } = lantern(t);
  standIn(t, library, {
    picture: `export const picture = () => { throw new Error("a page is torn"); };`,
  });
  await build();
  const { message } = await fails("blender_inspect_model", {
    packId,
    modelId,
    view: "front",
    userPrompt: "Look",
  });
  assert.match(message, /can't be drawn: a page is torn/);
  delete process.env.CATKIT_FLESH;
  await inspect("front");
});

const typescript = 'import { box } from "flesh";\nexport default box(1, 1, 1);';

test("close-ups show places that can be seen before those shut inside", async (t) => {
  // A closed box, with one place in its middle and one at its side.
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [k & 1, (k >> 1) & 1, (k >> 2) & 1]);
  const sides = [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 3, 7, 5],
  ].flatMap(([a, b, c, d]) => [a, b, c, a, c, d]);
  const { ok, library, packId, modelId, inspect } = lantern(t);
  standIn(t, library, {
    read: `const part = { name: "Body", parts: [], shape: { bounds: { low: [0, 0, 0], high: [1, 1, 1] }, mesh: { co: ${JSON.stringify(corners)}, corners: ${JSON.stringify(sides)}, layers: [] } } };
export const read = () => [part];
export const open = () => ({ parts: [part], skeletons: [] });
export const morphs = () => [];`,
    facts: modules.facts.replace(
      /pairs: \[.+?\}\]/,
      `pairs: [{ parts: ["Body", "Core"], crossing: true, at: [0.5, -0.5, 0.5], size: 0.2 }, { parts: ["Body", "Lid"], crossing: true, at: [1, -0.5, 0.5], size: 0.1 }]`,
    ),
  });
  await ok("change_setting", { name: "models.engine", value: "flesh" });
  await ok("blender_create_model", { packId, modelId, code: typescript, note: "First" });
  const { panels } = (await inspect("contacts")).contactLayout;
  assert.deepEqual(
    panels.map(({ parts }: { parts: string[] }) => parts[1]),
    ["Lid", "Core"],
  );
  assert.ok(panels[0].camera[0] > 1, "the camera stands outside");
});

/** A pack with a palette and a TypeScript module, and new models set to Flesh. */
async function workshop(t: TestContext) {
  const made = lantern(t);
  const { ok, library, packId } = made;
  standIn(t, library);
  await ok("change_setting", { name: "models.engine", value: "flesh" });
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
  await ok("pack_module", { packId, name: "parts", code: "// Shared parts.\nexport const a = 1;" });
  const revision = () => getPack(packId).models[0]!.revisions.at(-1)!;
  return { ...made, revision };
}

test("a TypeScript script builds, changes and answers with Flesh, and no Blender starts", async (t) => {
  const { ok, fails, blenders, packId, modelId, inspect, revision } = await workshop(t);
  const code = `import { a } from "parts";\n${typescript}`;
  const built = await ok("blender_create_model", { packId, modelId, code, note: "First" });
  const [closeUp] = (await inspect("contacts")).contactLayout.panels;
  assert.deepEqual([closeUp.kind, closeUp.parts], ["crossing", ["Body", "Lid"]]);
  assert.deepEqual(built.geometry.notes, ["Lid hangs in the air."]);
  assert.deepEqual(JSON.parse(built.geometry.printed).palette, {
    Oak: "#9a6b42",
    "Oak shadow": "#6b4628",
    Iron: "#4a4e57",
  });
  assert.equal(revision().source, "flesh");
  assert.match(revision().scriptPath!, /\.ts$/);
  assert.match(revision().modules!.parts!, /^modules\/parts\/[0-9a-f]{12}\.ts$/);
  const edits = [{ oldText: "box(1, 1, 1)", newText: "box(2, 1, 1)" }];
  await ok("blender_refine_model", { packId, modelId, edits, note: "Wider" });
  assert.equal(getPack(packId).models[0]!.revisions.length, 2);
  // A changed module makes it outdated, and one call builds it again.
  await ok("pack_module", { packId, name: "parts", code: "// Shared parts.\nexport const a = 2;" });
  assert.equal((await ok("build_models", { packId, module: "parts", preview: false })).built, 1);
  const asked = await ok("blender_query_model", { packId, modelId, code: typescript });
  assert.equal(JSON.parse(asked.printed).asked, true);
  await inspect("review");
  assert.equal(blenders.jobs.length, 0);

  // What Flesh can't do is said, and Blender doesn't step in.
  const refused = async (operation: string, input: object, says: RegExp) => {
    const { message } = await fails(operation, { packId, modelId, userPrompt: "x", ...input });
    assert.match(message, says);
  };
  assert.match((await inspect("wireframe")).verification, /drawn by Flesh/);
  await refused("blender_query_model", { code: "print(1)" }, /Ask in TypeScript/);
  await refused("blender_refine_model", { code: typescript, note: "x" }, /keeps no scene/);
  await refused(
    "blender_refine_model",
    { code: "import bpy", rebuild: true, note: "x" },
    /made with Flesh and keeps it/,
  );
  const module = await fails("pack_module", { packId, name: "parts", code: "a = 1" });
  assert.match(module.message, /parts is TypeScript/);
  assert.equal(blenders.jobs.length, 0);
  assert.equal(getPack(packId).models[0]!.revisions.length, 3);
});

test("a finished file is changed by a script that gets it, and edits run on the same file", async (t) => {
  const { ok, blenders, library, packId } = await workshop(t);
  const file = path.join(library, "cart.glb");
  fs.copyFileSync(new URL("../../fixtures/lantern.glb", import.meta.url), file);
  await ok("import_models", { packId, files: [file] });
  const model = () => getPack(packId).models.find(({ name }) => /cart/i.test(name))!;
  const inBlender = blenders.jobs.length;
  const { length } = fs.readFileSync(file);
  const refine = (input: object) =>
    ok("blender_refine_model", { packId, modelId: model().id, note: "x", ...input });
  const changed = await refine({ code: typescript });
  assert.equal(JSON.parse(changed.geometry.printed).change, length);
  assert.equal(changed.scriptBase, "parent");
  const [first, second] = model().revisions;
  assert.deepEqual([second!.source, second!.parentRevisionId], ["flesh", first!.id]);
  const edited = await refine({ edits: [{ oldText: "box(1, 1, 1)", newText: "box(2, 1, 1)" }] });
  assert.equal(JSON.parse(edited.geometry.printed).change, length);
  assert.equal(edited.parentRevisionId, first!.id);
  await ok("edit_model", { packId, modelId: model().id, selectedRevisionId: first!.id });
  const anew = await refine({ code: typescript, rebuild: true });
  assert.equal(JSON.parse(anew.geometry.printed).change, undefined);
  await ok("edit_model", { packId, modelId: model().id, selectedRevisionId: first!.id });
  assert.equal(blenders.jobs.length, inBlender);
});

test("a script for Flesh says what is wrong, ends in time, and reaches no file or key", async (t) => {
  const { ok, fails, packId, modelId } = await workshop(t);
  const build = (word: string, more = {}) =>
    fails("blender_create_model", {
      packId,
      modelId,
      code: `// ${word}\n${typescript}`,
      note: "x",
      ...more,
    });
  const wrong = await build("wrong");
  assert.equal(
    wrong.message,
    "Line 3: There is no cylinder. Write drum(radius, height).\nBefore that it printed:\nso far",
  );
  const slow = await build("hang", { timeoutSeconds: 1 });
  assert.equal(slow.code, "script_timeout");
  process.env.CATKIT_TEST_KEY = "secret";
  t.after(() => delete process.env.CATKIT_TEST_KEY);
  const made = await ok("blender_create_model", {
    packId,
    modelId,
    code: `// reach\n${typescript}`,
    note: "x",
  });
  const [read, write, names] = JSON.parse(made.geometry.printed);
  assert.deepEqual([read, write], ["ERR_ACCESS_DENIED", "ERR_ACCESS_DENIED"]);
  assert.ok(!names.includes("CATKIT_TEST_KEY") && !names.includes("HOME"));
});

test("Python stays Blender's whatever new models are asked for in, and TypeScript Flesh's", async (t) => {
  const { ok, fails, blenders, build, packId, modelId, revision } = await workshop(t);
  await build();
  assert.equal(revision().source, "blender");
  const inBlender = blenders.jobs.length;
  await ok("blender_refine_model", {
    packId,
    modelId,
    edits: [{ oldText: "box()", newText: "box(2)" }],
    note: "Bigger",
  });
  assert.equal(revision().source, "blender");
  assert.match(revision().scriptPath!, /\.py$/);
  assert.ok(blenders.jobs.slice(inBlender).some(({ code }) => code.includes("box(2)")));
  const crossed = await fails("blender_refine_model", {
    packId,
    modelId,
    code: typescript,
    rebuild: true,
    note: "x",
  });
  assert.match(crossed.message, /made with Blender and keeps it/);
});
