import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { unzipSync } from "fflate";
import { checkPack, type Item } from "../scripts/format-2/check.ts";
import { fieldsOf, schemaFields, validator, type Schema } from "./format-schema.ts";

const root = path.join(import.meta.dirname, "../fixtures/format-2");
const library = new Map(
  fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => [path.relative(root, file).replaceAll("\\", "/"), fs.readFileSync(file)]),
);
const json = (file: string) => JSON.parse(library.get(file)!.toString("utf8")) as Item;
const files = (pattern: RegExp) => [...library.keys()].filter((file) => pattern.test(file));
const packs = files(/^packs\/[^/]+\/pack\.json$/);

const read = (name: string) =>
  fs.readFileSync(new URL(`../docs/format-2/${name}.schema.json`, import.meta.url), "utf8");
const packSchema = JSON.parse(read("pack")) as Schema;
const remarkSchema = JSON.parse(read("remark")) as Schema;
// The validator takes one file, so a removal's schema gets the pack's definitions.
const removalSchema = {
  ...(JSON.parse(read("removal").replaceAll("pack.schema.json#", "#")) as Schema),
  definitions: packSchema.definitions!,
};

test("every field of the schemas of format 2 is in its example, and nothing else", () => {
  for (const [schema, found] of [
    [packSchema, packs],
    [remarkSchema, files(/\/remarks\/.*\.json$/)],
    [removalSchema, files(/\/removed\/.*\.json$/)],
  ] as const) {
    const check = validator(schema);
    const seen = new Set<string>();
    for (const file of found) {
      assert.equal(check(json(file)), undefined, file);
      if (schema !== removalSchema)
        assert.deepEqual([...fieldsOf(schema, json(file), seen).unknown], [], file);
    }
    if (schema !== removalSchema)
      assert.deepEqual(
        [...schemaFields(schema)].filter((name) => !seen.has(name)),
        [],
      );
  }
  for (const file of packs) assert.deepEqual(checkPack(json(file)), [], file);
});

test("a kept state of format 2 is a valid pack without what it doesn't bring back", () => {
  const check = validator({
    ...(JSON.parse(read("state").replaceAll("pack.schema.json#", "#")) as Schema),
    definitions: packSchema.definitions!,
  });
  const states = files(/\/states\/.*\.json$/);
  assert.ok(states.length);
  for (const file of states) {
    const state = json(file) as { pack: Item };
    assert.equal(check(state), undefined, file);
    assert.equal(validator(packSchema)(state.pack), undefined, file);
    assert.deepEqual(checkPack(state.pack), [], file);
    for (const field of ["example", "favorite", "project", "olderOf", "cover", "checkpoint"])
      assert.ok(!(field in state.pack), field);
    for (const field of ["captures", "films", "releases"])
      assert.deepEqual(state.pack[field], [], field);
  }
});

test("a pack of format 2 has the files that follow from its IDs", () => {
  type Items = (Item & { id: string; name: string; type: string; version: string })[];
  for (const file of packs) {
    const pack = json(file) as Record<string, Items>;
    const folder = path.posix.dirname(file);
    const expected = [
      ...pack.models!.flatMap((model) =>
        (model.versions as Items).flatMap((version) => {
          const { script, vox, blend } = version as { script?: Item; vox?: true; blend?: true };
          return ["glb", script?.type, vox && "vox", blend && "blend"].flatMap((ending) =>
            ending ? `models/${model.id}/${version.id}.${String(ending)}` : [],
          );
        }),
      ),
      ...pack.modules!.map(({ name, version, type }) => `modules/${name}/${version}.${type}`),
      ...pack.effectSets!.map(({ name, version }) => `effects/${name}/${version}.fx.json`),
      ...pack.references!.map(({ id, type }) => `references/${id}.${type}`),
      ...pack.skies!.map(({ id, type }) => `skies/${id}.${type}`),
      ...pack.captures!.map(({ id }) => `captures/${id}.png`),
      ...pack.films!.map(({ id, type }) => `films/${id}.${type}`),
      ...pack.documents!.flatMap(({ id, type, pages }) => [
        `documents/${id}/source.${type}`,
        ...(pages ? [`documents/${id}/text.json`] : []),
      ]),
    ];
    for (const one of expected) assert.ok(library.has(`${folder}/${one}`), one);
  }
  for (const file of files(/\/(modules|effects)\//)) {
    const hash = createHash("sha256").update(library.get(file)!).digest("hex").slice(0, 16);
    assert.equal(path.basename(file).split(".")[0], hash);
  }
});

test("a backup of format 2 lists all it has", () => {
  const [name] = files(/^deleted\//);
  const entries = unzipSync(library.get(name!)!);
  const list = JSON.parse(Buffer.from(entries["backup.json"]!).toString("utf8")) as {
    files: { path: string; bytes: number; sha256: string }[];
  };
  assert.deepEqual(list.files.map((file) => file.path).concat("backup.json"), Object.keys(entries));
  for (const file of list.files) {
    const contents = entries[file.path]!;
    assert.equal(contents.length, file.bytes);
    assert.equal(createHash("sha256").update(contents).digest("hex"), file.sha256);
  }
});

test("a pack of format 2 with a broken link isn't valid", () => {
  type Loose = Record<string, any>; // eslint-disable-line typescript/no-explicit-any
  const gone = "00000009-0000-4000-8000-000000000001";
  const breaks: [string, (pack: Loose) => void][] = [
    ["twice", (pack) => pack.models.push(pack.models[0])],
    ["current version", (pack) => (pack.models[0].current = gone)],
    ["current version", (pack) => delete pack.models[0].current],
    ["isn't before it", (pack) => pack.models[0].versions.reverse()],
    ["names a version", (pack) => (pack.models[0].reviews[0].version = gone)],
    ["for a model", (pack) => (pack.references[0].model = gone)],
    ["a model that isn't there", (pack) => (pack.scenes[0].objects[0].model = gone)],
    ["a group that isn't there", (pack) => (pack.scenes[0].groups = [])],
    ["attached to one", (pack) => (pack.scenes[0].objects[1].attached.to = gone)],
    [
      "to itself",
      ({ scenes: [{ objects }] }) =>
        (objects[0].attached = { ...objects[1].attached, to: objects[1].id }),
    ],
    ["a part and a pose", (pack) => (pack.scenes[0].objects[0].part = "Leaf")],
    ["no effect", (pack) => (pack.effectSets = [])],
    ["sky isn't one", (pack) => (pack.skies = [])],
    ["world's scene", (pack) => (pack.world.shot = gone)],
    ["cover", (pack) => (pack.captures = [])],
    ["leading reference", (pack) => (pack.leadReference = gone)],
    ["leading model", (pack) => (pack.leadModels = [pack.models[0].id, gone])],
    ["for releases", (pack) => (pack.release.scene = gone)],
    ["orbit and camera keys", (pack) => (pack.scenes[0].shots[1].film.orbit = 90)],
    ["out of order", (pack) => pack.scenes[0].shots[1].film.cameraKeys.reverse()],
  ];
  for (const [problem, change] of breaks) {
    const pack = json(packs[0]!);
    change(pack);
    assert.ok(
      checkPack(pack).some((said) => said.includes(problem)),
      `${problem}: ${checkPack(pack).join(" ")}`,
    );
  }
});
