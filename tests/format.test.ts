import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { removeFromPack, restoreRemoved } from "../src/main/pack-removal.ts";
import { addRemark, answerRemark, markRead, packRemarks } from "../src/main/remarks.ts";
import * as store from "../src/main/store.ts";
import { digestOf } from "../src/main/zip.ts";
import { removeTemporary, temporaryFolder } from "../src/main/temporary.ts";
import type { Pack } from "../src/shared/pack.ts";
import { seat } from "../src/shared/scene-fit.ts";
import { fieldsOf, readSchema, resolved, schemaFields, validator } from "./format-schema.ts";
import type { StorePiece } from "../src/shared/store-pack.ts";
import type { Schema } from "./format-schema.ts";

const example = path.join(import.meta.dirname, "../fixtures/format/packs-data");
const everyField = "00000001-0000-4000-8000-000000000001";
const older = "00000002-0000-4000-8000-000000000001";
const packSchema = readSchema("pack");
const remarkSchema = readSchema("remarks");
const checkPack = validator(packSchema);
const checkRemark = validator(remarkSchema);

const parse = (file: string) => JSON.parse(fs.readFileSync(file, "utf8")) as unknown;

/** A copy of the example library that the store reads and writes. */
function library(t: TestContext): string {
  const folder = temporaryFolder("format");
  fs.cpSync(example, folder, { recursive: true });
  const before = process.env.CATKIT_DATA_DIR;
  process.env.CATKIT_DATA_DIR = folder;
  t.after(() => {
    if (before === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = before;
    removeTemporary(folder);
  });
  return folder;
}

function filesIn(folder: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true }))
    if (entry.isFile()) {
      const file = path.join(entry.parentPath, entry.name);
      found.set(path.relative(folder, file).replaceAll("\\", "/"), fs.readFileSync(file, "hex"));
    }
  return found;
}

/** Fails unless the schema takes the pack as it is on disk and names all it holds. */
function assertInFormat(root: string, packId: string): void {
  const folder = path.join(root, "packs", packId);
  const pack = parse(path.join(folder, "pack.json"));
  assert.equal(checkPack(pack), undefined);
  assert.deepEqual([...fieldsOf(packSchema, pack).unknown], []);
  const remarks = path.join(folder, "remarks");
  for (const name of fs.existsSync(remarks) ? fs.readdirSync(remarks) : []) {
    if (!name.endsWith(".json")) continue;
    const remark = parse(path.join(remarks, name));
    assert.equal(checkRemark(remark), undefined);
    assert.deepEqual([...fieldsOf(remarkSchema, remark).unknown], []);
  }
}

test("every field of the schemas is in the example library, and nothing else", () => {
  for (const packId of [everyField, older]) assertInFormat(example, packId);
  const seen = new Set<string>();
  for (const packId of [everyField, older])
    fieldsOf(packSchema, parse(path.join(example, "packs", packId, "pack.json")), seen);
  assert.deepEqual(
    [...schemaFields(packSchema)].filter((name) => !seen.has(name)),
    [],
  );
  const said = new Set<string>();
  const remarks = path.join(example, "packs", everyField, "remarks");
  for (const name of fs.readdirSync(remarks).filter((item) => item.endsWith(".json")))
    fieldsOf(remarkSchema, parse(path.join(remarks, name)), said);
  assert.deepEqual(
    [...schemaFields(remarkSchema)].filter((name) => !said.has(name)),
    [],
  );
});

test("a changed name changes nothing else in the example library", (t) => {
  const root = library(t);
  const before = filesIn(root);
  assert.deepEqual(
    store
      .listPacks()
      .map(({ id }) => id)
      .sort(),
    [everyField, older],
  );
  for (const packId of [everyField, older]) {
    const file = path.join(root, "packs", packId, "pack.json");
    const text = fs.readFileSync(file, "utf8");
    const { name, updatedAt } = store.getPack(packId);
    const renamed = store.updatePack(packId, { name: "Another name" });
    assert.equal(
      fs.readFileSync(file, "utf8"),
      text
        .replace(`"name":${JSON.stringify(name)}`, '"name":"Another name"')
        .replace(`"updatedAt":"${updatedAt}"`, `"updatedAt":"${renamed.updatedAt}"`),
    );
  }
  const after = filesIn(root);
  assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
  const changed = [...after].filter(([name, contents]) => before.get(name) !== contents);
  assert.deepEqual(
    changed.map(([name]) => name).sort(),
    [everyField, older].map((packId) => `packs/${packId}/pack.json`),
  );
});

/** Adds a field no CatKit knows to every object with fields of its own, and counts them. */
function addUnknown(value: unknown, given: Schema, root = packSchema): number {
  const schema = resolved(root, given);
  if (Array.isArray(value))
    return value.reduce((sum: number, item) => sum + addUnknown(item, schema.items ?? {}, root), 0);
  if (!value || typeof value !== "object") return 0;
  const { properties = {}, additionalProperties } = schema;
  let count = 0;
  for (const [name, item] of Object.entries(value))
    count += addUnknown(
      item,
      properties[name] ?? (typeof additionalProperties === "object" ? additionalProperties : {}),
      root,
    );
  if (additionalProperties !== undefined) return count;
  (value as Record<string, unknown>).fromLater = { kept: true };
  return count + 1;
}

test("fields that CatKit doesn't know stay in a pack through other edits and a backup", async (t) => {
  const root = library(t);
  const file = path.join(root, "packs", everyField, "pack.json");
  const pack = parse(file) as Pack;
  const added = addUnknown(pack, packSchema);
  fs.writeFileSync(file, JSON.stringify(pack));
  const count = () => fs.readFileSync(file, "utf8").split('"fromLater"').length - 1;
  assert.equal(count(), added);
  assert.equal(checkPack(pack), undefined);

  store.setScene(everyField, structuredClone(pack.scenes[0]!));
  store.updateModel(everyField, pack.models[0]!.id, { brief: "Another brief." });
  store.updatePack(everyField, { styleNotes: "Other notes." });
  assert.equal(count(), added);

  const zip = path.join(root, "later.catkit.zip");
  await store.exportBackup(everyField, zip);
  const leftOut: string[] = [];
  const { id } = await store.restoreBackup(zip, { onLeftOut: (items) => leftOut.push(...items) });
  assert.deepEqual(leftOut, []);
  const restored = fs.readFileSync(path.join(root, "packs", id, "pack.json"), "utf8");
  assert.equal(restored.split('"fromLater"').length - 1, added);
  store.setScene(id, store.getPack(id).scenes[0]!);
});

test("a saved scene's known fields are checked beside ones CatKit doesn't know", (t) => {
  library(t);
  const [scene] = store.getPack(everyField).scenes;
  const later = { fromLater: true };
  for (const change of [
    { environment: { ...scene!.environment, ...later, fogDensity: 9 } },
    { lights: [scene!.lights![0]!, { ...scene!.lights![0]!, ...later }] },
    { particles: [{ ...scene!.particles![0]!, ...later, count: 0 }] },
  ])
    assert.throws(() => store.setScene(everyField, { ...scene!, ...change } as never));
});

test("fields that CatKit doesn't know stay in a remark through an answer", (t) => {
  const root = library(t);
  const folder = path.join(root, "packs", everyField, "remarks");
  const name = fs.readdirSync(folder).find((item) => item.endsWith(".json"))!;
  const remark = parse(path.join(folder, name));
  const added = addUnknown(remark, remarkSchema, remarkSchema);
  const file = path.join(folder, `${name}.new`);
  fs.writeFileSync(file, JSON.stringify(remark));
  fs.renameSync(file, path.join(folder, name));
  markRead(everyField, name.slice(0, -5), "another agent");
  answerRemark(everyField, name.slice(0, -5), "another agent", "I did.");
  const text = fs.readFileSync(path.join(folder, name), "utf8");
  assert.match(text, /I did\./);
  assert.equal(text.split('"fromLater"').length - 1, added);
});

test("what the app writes is in the format", async (t) => {
  const root = library(t);
  const pack = store.createPack("New");
  const scene = pack.scenes[0]!.id;
  const file = (relative: string) =>
    fs.readFileSync(path.join(root, "packs", everyField, relative));
  const source = store.getPack(everyField);
  const [door] = source.models;
  const revision = door!.revisions[1]!;

  store.savePackModule(pack.id, "boards", "export const board = 1;\n");
  const [model, other] = store.addModels(pack.id, [
    { name: "Gate", brief: "A gate.", folder: "garden", tags: ["wood"] },
    { name: "Post" },
  ]);
  store.addRevision(pack.id, model!.id, file(revision.path), "flesh", "First.", {
    script: "export {};\n",
    scriptBase: "empty",
    vox: file(source.models[1]!.revisions[0]!.voxPath!),
    modules: { boards: store.getPack(pack.id).modules![0]!.path },
  });
  store.addRevision(pack.id, other!.id, file(revision.path), "import", "", {
    polyhaven: source.models[0]!.revisions[0]!.polyhaven!,
  });
  store.updateModel(pack.id, model!.id, {
    role: "deliverable",
    collision: "convex",
    provenance: { author: "Someone" },
    triangleBudget: 900,
  });
  const at = "2026-01-02T03:04:05.678Z";
  const made = store.getPack(pack.id).models[0]!;
  for (const mode of ["blockout", "ready"] as const)
    store.updateModelReviews(pack.id, model!.id, {
      acceptance: door!.acceptance!,
      review: {
        mode,
        revisionId: made.selectedRevisionId!,
        verdict: "ready",
        defects: [],
        reviewer: "a test",
        at,
      },
    });
  store.savePalette(pack.id, { ...source.palettes![0]!, id: crypto.randomUUID() });
  store.savePackNote(pack.id, { title: "Note", text: "Text." });
  store.saveWorkCheckpoint(pack.id, { objective: "Go on.", completed: [], next: [], issues: [] });
  store.addReference(
    pack.id,
    "Reference",
    file(source.references[0]!.path).toString("base64"),
    "image/png",
  );
  store.addMarkdownDocument(pack.id, "read.md", "# Read\n");
  store.importHdri(pack.id, path.join(root, "packs", everyField, source.hdris![0]!.path), {
    provenance: { license: "CC0-1.0" },
  });
  store.saveEffects(pack.id, {
    set: "sparks",
    ...(({ kinds, effects }) => ({ kinds, effects }))(store.readEffects(everyField, "sparks")),
  });
  const { version } = store.getPack(pack.id).effectSets![0]!;
  store.recordEffectReview(pack.id, "sparks", version, [
    { model: "burst", verdict: "ready", defects: [] },
  ]);
  const { hdris } = store.getPack(pack.id);
  const like = structuredClone(source.scenes[0]!);
  for (const object of like.objects) object.modelId = model!.id;
  for (const shot of like.shots!)
    for (const motion of shot.film?.objects ?? []) if (motion.modelId) motion.modelId = model!.id;
  like.environment!.hdri!.path = hdris![0]!.path;
  store.setScene(pack.id, like);
  store.updatePack(pack.id, {
    world: { sceneId: like.id, shotId: like.shots![0]!.id, at: [0, 0, 0] },
    license: "CC0",
    releaseNotes: "Notes.",
    releaseFbx: false,
    keepPartNames: true,
    noTextures: true,
    showcaseSceneId: scene,
    triangleBudget: 3000,
  });
  const png = file(source.captures[0]!).toString("base64");
  const { captures } = store.saveCapture(pack.id, png, scene);
  store.renameCapture(pack.id, captures[0]!, "A name");
  store.setPackCover(pack.id, captures[0]!);
  store.setPackFavorite(pack.id, true);
  store.saveFilm(pack.id, file(source.films![0]!.path), "gif", {
    name: "Film",
    sceneId: like.id,
    shotId: like.shots![0]!.id,
    seconds: 2,
  });
  store.copyFromPack(pack.id, everyField, { modelIds: [door!.id] });
  const glb = { path: "gate.glb", kind: "glb" as const };
  store.recordRelease(
    pack.id,
    "1.0",
    path.join(root, "new-1.0.zip"),
    { [glb.path]: digestOf(file(revision.path)) } as never,
    [
      {
        modelId: model!.id,
        name: "Gate",
        revisionId: made.selectedRevisionId!,
        revisionNote: "First.",
        collision: "none",
        files: [glb],
      } as unknown as StorePiece,
    ],
    digestOf(Buffer.from("zip")),
  );
  const remark = addRemark(pack.id, { text: "Look." }, file(source.captures[0]!));
  markRead(pack.id, remark.id, "an agent");
  answerRemark(pack.id, remark.id, "an agent", "I did.");
  assertInFormat(root, pack.id);

  const { id } = removeFromPack(pack.id, { modelIds: [model!.id], captures: [captures[0]!] });
  assertInFormat(root, pack.id);
  restoreRemoved(pack.id, id);
  assertInFormat(root, pack.id);
});

test("both example packs come back from a backup in the format", async (t) => {
  const root = library(t);
  for (const packId of [everyField, older]) {
    const zip = path.join(root, `${packId}.catkit.zip`);
    await store.exportBackup(packId, zip);
    const restored = await store.restoreBackup(zip);
    assertInFormat(root, restored.id);
    assert.equal(packRemarks(restored.id).length, packRemarks(packId).length);
  }
});

test("a pack that lost pictures can be backed up without them", async (t) => {
  const root = library(t);
  const { models, captures, coverCapture } = store.getPack(everyField);
  const picture = models[0]!.references[0]!;
  for (const file of [picture.path, captures[0]!])
    fs.rmSync(path.join(root, "packs", everyField, file));
  const zip = path.join(root, "lost.catkit.zip");
  let leftOut: string[] = [];
  await store.exportBackup(everyField, zip, { onLeftOut: (items) => (leftOut = items) });
  assert.deepEqual(leftOut, [
    'the reference "Hinge" of the model "Door"',
    `the capture ${captures[0]}`,
  ]);
  const restored = await store.restoreBackup(zip);
  assertInFormat(root, restored.id);
  assert.deepEqual([restored.models[0]!.references, restored.captures], [[], captures.slice(1)]);
  assert.equal(restored.coverCapture, coverCapture === captures[0] ? undefined : coverCapture);
  assert.equal(
    store.getPack(everyField).models[0]!.references.length,
    1,
    "the pack stays as it is",
  );
});

test("the example's attached piece is where attaching puts it", (t) => {
  library(t);
  const pack = store.getPack(everyField);
  const [scene] = pack.scenes;
  const child = scene!.objects.find(({ attached }) => attached)!;
  const parent = scene!.objects.find(({ id }) => id === child.attached!.to)!;
  const placed = seat(parent, child, child.attached!, store.modelSpots(pack));
  for (const field of ["position", "rotation"] as const)
    placed[field].forEach((value, axis) =>
      assert.ok(Math.abs(value - child[field][axis]!) < 1e-6, `${field} ${placed[field].join()}`),
    );
});

test("a copy whose part a version lost stays, and the scene can be saved", (t) => {
  library(t);
  const pack = store.getPack(everyField);
  const scene = structuredClone(pack.scenes[0]!);
  scene.objects.find(({ part }) => part)!.part = "Gone";
  const saved = store.updateScene(everyField, scene.id, () => ({ scene, result: undefined })).pack;
  assert.match(store.sceneFit(saved, saved.scenes[0]!).issues.join(), /can't show its part Gone/);
});

test("the example removal can be put back", (t) => {
  const root = library(t);
  const [record] = fs.readdirSync(path.join(root, "packs", everyField, "removed"));
  restoreRemoved(everyField, record!.slice(0, -5));
  assertInFormat(root, everyField);
  const { models, scenes, captures } = store.getPack(everyField);
  assert.deepEqual([models[1]!.name, scenes[2]!.name, captures.length], ["Post", "Dusk", 3]);
  assert.equal(scenes[0]!.objects.length, 3);
});

test("the documents' examples are in the format", () => {
  const examples = (name: string) =>
    [
      ...fs
        .readFileSync(path.join(import.meta.dirname, `../docs/format/${name}.md`), "utf8")
        .matchAll(/^```json\n(.*?)^```$/gms),
    ].map(([, text]) => JSON.parse(text!) as unknown);
  assert.deepEqual(examples("pack").map(checkPack), [undefined]);
  assert.deepEqual(examples("remarks").map(checkRemark), [undefined]);
});
