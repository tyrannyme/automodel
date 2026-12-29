import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fbxRecord, hasCurrentFbx } from "./fbx-copies.ts";

test("an FBX copy is used again only while nothing it was made from or with changed", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-fbx-copies-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const file = path.join(folder, "crate.glb");
  const copy = path.join(folder, "crate.checked.fbx");
  const note = path.join(folder, "crate.checked.json");
  const save = () => {
    fs.writeFileSync(file, "GLB");
    fs.writeFileSync(copy, "FBX");
    fs.writeFileSync(note, fbxRecord(fs.readFileSync(file), fs.readFileSync(copy)));
  };
  save();
  assert.equal(await hasCurrentFbx(file), true);

  fs.writeFileSync(file, "another GLB");
  assert.equal(await hasCurrentFbx(file), false);
  save();
  fs.writeFileSync(copy, "FB");
  assert.equal(await hasCurrentFbx(file), false, "cut short");

  save();
  const record = JSON.parse(fs.readFileSync(note, "utf8"));
  fs.writeFileSync(note, JSON.stringify({ ...record, converter: "another" }));
  assert.equal(await hasCurrentFbx(file), false, "other scripts");

  fs.writeFileSync(note, JSON.stringify({ ...record, converter: "old scripts", blender: "4.5.1" }));
  assert.equal(await hasCurrentFbx(file), false, "a copy from Blender");

  // One from before CatKit kept records could be from any converter.
  fs.rmSync(note);
  assert.equal(await hasCurrentFbx(file), false);
});
