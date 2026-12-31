import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { buildBlenderJobScript } from "../src/engine/lib/blender-job.ts";
import importFromPack from "../src/engine/tools/import_from_pack.ts";
import readCapture from "../src/engine/tools/read_capture.ts";
import saveAsReference from "../src/engine/tools/save_as_reference.ts";
import {
  addModel,
  addModelReference,
  addRevision,
  copyFromPack,
  createPack,
  getPack,
  readPackModules,
  savePackModule,
  savePalette,
  saveWorkCheckpoint,
} from "../src/main/store.ts";

const glb = fs.readFileSync(new URL("../fixtures/lantern.glb", import.meta.url));
const png = fs.readFileSync(new URL("../assets/icon.png", import.meta.url)).toString("base64");
let directory: string;
let previous: string | undefined;

beforeEach(() => {
  previous = process.env.CATKIT_DATA_DIR;
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-pack-references-"));
  process.env.CATKIT_DATA_DIR = directory;
});

afterEach(() => {
  if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
  else process.env.CATKIT_DATA_DIR = previous;
  fs.rmSync(directory, { recursive: true, force: true });
});

type Tool = { execute: (input: any, ctx: never) => unknown };
const run = async <T>(tool: Tool, input: object) => (await tool.execute(input, {} as never)) as T;

const chessSource = `"""Chess pieces in any palette color."""

def build_piece(kind, color):
    bpy.ops.mesh.primitive_cylinder_add(radius=0.02, depth=0.05, location=(0, 0, 0.025))
    print("built", kind, color)
    return kind
`;

/** The Chess Set the new pack builds on: a module, a palette and a pawn using both. */
function chessPack() {
  const pack = createPack("Chess Set");
  const module = savePackModule(pack.id, "chess_pieces", chessSource);
  const paletteId = crypto.randomUUID();
  savePalette(pack.id, {
    id: paletteId,
    name: "Ivory and ebony",
    colors: [
      { name: "Ivory", color: "#f1e6cf" },
      { name: "Ebony", color: "#2b2622" },
    ],
  });
  const pawn = addModel(pack.id, "White Pawn", "A turned wooden pawn, 5 cm tall.");
  addModelReference(pack.id, pawn.id, "Pawn sketch", png, "image/png");
  const referenceId = getPack(pack.id).models[0]!.references[0]!.id;
  addRevision(pack.id, pawn.id, glb, "blender", "Blockout", {
    script: "box()\n",
    scriptBase: "empty",
  });
  addRevision(pack.id, pawn.id, glb, "blender", "Use the module", {
    script: "from chess_pieces import build_piece\nbuild_piece('pawn', 'Ivory')\n",
    scriptBase: "empty",
    modules: { chess_pieces: module.path },
    paletteId,
    referenceIds: [referenceId],
    vox: Buffer.from("VOX pawn"),
  });
  saveWorkCheckpoint(pack.id, {
    objective: "Finish the knights",
    completed: ["Pawns"],
    next: ["Build the knight"],
    issues: [],
  });
  return { pack: getPack(pack.id), pawn, paletteId, referenceId, module };
}

test("an image pasted into an old chat stays out of the references until an agent saves it as one", async () => {
  const pack = createPack("Pasted");
  const model = addModel(pack.id, "Knight");
  const pasted = "chat-images/22222222-2222-4222-8222-222222222222.png";
  const root = path.join(directory, "packs", pack.id);
  fs.mkdirSync(path.join(root, "chat-images"));
  fs.writeFileSync(path.join(root, pasted), Buffer.from(png, "base64"));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "pack.json"), "utf8"));
  fs.writeFileSync(
    path.join(root, "pack.json"),
    JSON.stringify({ ...manifest, chatImages: [pasted] }),
  );
  assert.equal(getPack(pack.id).references.length, 0);

  const read = await run<{ base64: string; mediaType: string }>(readCapture, {
    packId: pack.id,
    path: pasted,
  });
  assert.equal(read.base64, png);
  assert.equal(read.mediaType, "image/png");

  const saved = await run<{ referenceId: string; path: string }>(saveAsReference, {
    packId: pack.id,
    path: pasted,
    name: "Helmet style",
    note: "Rounded visor, brass trim.",
    modelId: null,
  });
  const reference = getPack(pack.id).references.find((item) => item.id === saved.referenceId);
  assert.equal(reference?.name, "Helmet style");
  assert.equal(reference?.note, "Rounded visor, brass trim.");
  assert.equal(
    fs.readFileSync(path.join(directory, "packs", pack.id, saved.path)).toString("base64"),
    png,
  );
  await run(saveAsReference, { packId: pack.id, path: pasted, name: "Visor", modelId: model.id });
  assert.equal(getPack(pack.id).models[0]!.references[0]!.name, "Visor");
  await assert.rejects(
    run(saveAsReference, { packId: pack.id, path: "../pack.json", name: "Escape" }),
    /not found among this pack's pasted images/,
  );
});

test("a copied module keeps its code and version, and imports in the new pack", async (t) => {
  const { pack: chess, module } = chessPack();
  const own = createPack("Smooth Chess");
  const copied = await run<{
    from: { name: string };
    modules: Array<{ name: string; version: string; copiedFrom: string }>;
  }>(importFromPack, { packId: own.id, fromPackId: chess.id, modules: ["chess_pieces"] });
  const version = module.path.slice(-15, -3);
  assert.equal(copied.from.name, "Chess Set");
  assert.deepEqual(copied.modules, [
    { name: "chess_pieces", version, copiedFrom: `Chess Set / chess_pieces ${version}` },
  ]);
  const modules = readPackModules(own.id);
  assert.equal(modules.chess_pieces!.code, chessSource);
  assert.equal(modules.chess_pieces!.path, module.path, "The history starts at the same version");
  assert.equal(getPack(own.id).modules![0]!.copiedFrom, `Chess Set / chess_pieces ${version}`);
  // Editing the copy changes this pack only and keeps where it came from.
  savePackModule(own.id, "chess_pieces", `${chessSource}\nSMOOTH = True\n`);
  assert.match(getPack(own.id).modules![0]!.copiedFrom!, /^Chess Set/);
  assert.equal(readPackModules(chess.id).chess_pieces!.code, chessSource);
  assert.throws(
    () => copyFromPack(own.id, chess.id, { modules: ["chess_pieces"] }),
    /already has a different module named chess_pieces/,
  );

  const blender = process.env.CATKIT_TEST_BLENDER ?? "blender";
  if (spawnSync(blender, ["--version"], { timeout: 10_000 }).status !== 0)
    return t.skip("Blender executable unavailable; set CATKIT_TEST_BLENDER.");
  // The job a model script in the new pack runs: this pack's modules, by name.
  const work = fs.mkdtempSync(path.join(directory, "job-"));
  const script = path.join(work, "job.py");
  fs.writeFileSync(
    script,
    buildBlenderJobScript({
      work,
      report: path.join(work, "report.json"),
      code: "import chess_pieces\nchess_pieces.build_piece('pawn', 'Ivory')\nprint(chess_pieces.SMOOTH)\n",
      references: {},
      modules: Object.fromEntries(
        Object.entries(readPackModules(own.id)).map(([name, { code }]) => [name, code]),
      ),
    }),
  );
  const result = spawnSync(
    blender,
    ["--background", "--factory-startup", "--python-exit-code", "1", "--python", script],
    { encoding: "utf8", timeout: 80_000 },
  );
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = JSON.parse(fs.readFileSync(path.join(work, "report.json"), "utf8"));
  assert.deepEqual(report.modules, ["chess_pieces"]);
  assert.equal(report.printed, "built pawn Ivory\nTrue\n");
});

test("a copied model brings its version, script, palette, references and modules, with provenance", () => {
  const { pack: chess, pawn, paletteId, referenceId, module } = chessPack();
  const own = createPack("Smooth Chess");
  const copied = copyFromPack(own.id, chess.id, { modelIds: [pawn.id] });
  assert.equal(copied.models.length, 1);
  assert.equal(copied.models[0]!.copiedFrom, "Chess Set / White Pawn v2");
  assert.deepEqual(
    copied.modules.map((item) => item.name),
    ["chess_pieces"],
  );
  assert.deepEqual(
    copied.palettes.map((item) => item.copiedFrom),
    ["Chess Set / Ivory and ebony"],
  );

  const pack = getPack(own.id);
  const model = pack.models[0]!;
  const revision = model.revisions[0]!;
  assert.equal(model.name, "White Pawn");
  assert.equal(model.brief, "A turned wooden pawn, 5 cm tall.");
  assert.equal(model.selectedRevisionId, revision.id);
  assert.equal(revision.note, "Copied from Chess Set / White Pawn v2");
  assert.equal(revision.scriptBase, "empty");
  assert.deepEqual(revision.modules, { chess_pieces: module.path });
  assert.equal(revision.paletteId, paletteId);
  assert.deepEqual(revision.referenceIds, [referenceId]);
  assert.equal(model.references[0]!.id, referenceId);
  const file = (relative: string) => path.join(directory, "packs", own.id, relative);
  assert.deepEqual(fs.readFileSync(file(revision.path)), glb);
  assert.match(fs.readFileSync(file(revision.scriptPath!), "utf8"), /build_piece\('pawn'/);
  assert.equal(revision.voxPath, `models/${model.id}/${revision.id}.vox`);
  assert.equal(fs.readFileSync(file(revision.voxPath!), "utf8"), "VOX pawn");
  assert.ok(fs.existsSync(file(model.references[0]!.path)));
  assert.ok(model.references[0]!.path.startsWith(`models/${model.id}/`));
  assert.equal(pack.palettes![0]!.copiedFrom, "Chess Set / Ivory and ebony");

  assert.throws(
    () => copyFromPack(own.id, chess.id, { modelIds: [pawn.id] }),
    /already has a model named White Pawn/,
  );
  assert.throws(() => copyFromPack(own.id, own.id, { modules: [] }), /another pack/);
  // The source pack is untouched.
  assert.equal(getPack(chess.id).models[0]!.revisions.length, 2);
  assert.equal(getPack(chess.id).models[0]!.id, pawn.id);
});
