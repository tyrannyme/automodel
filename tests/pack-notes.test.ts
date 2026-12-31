import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { createPack, deletePackNote, getPack, savePackNote } from "../src/main/store.ts";
import { maxPackNotes } from "../src/shared/pack-notes.ts";

let directory: string;
let previousDirectory: string | undefined;
beforeEach(() => {
  previousDirectory = process.env.CATKIT_DATA_DIR;
  directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-pack-notes-"));
  process.env.CATKIT_DATA_DIR = directory;
});
afterEach(() => {
  if (previousDirectory === undefined) delete process.env.CATKIT_DATA_DIR;
  else process.env.CATKIT_DATA_DIR = previousDirectory;
  fs.rmSync(directory, { recursive: true, force: true });
});

test("notes are added, replaced by ID, bounded and removed", () => {
  const pack = createPack("Notes fixture");
  const note = savePackNote(pack.id, { title: " Pallet ", text: "1200 × 800 mm" });
  assert.equal(note.title, "Pallet");
  const updated = savePackNote(pack.id, { title: "Pallet", text: "1200 × 800 × 144 mm" }, note.id);
  assert.equal(updated.id, note.id);
  assert.deepEqual(
    getPack(pack.id).notes?.map((item) => item.text),
    ["1200 × 800 × 144 mm"],
  );
  assert.throws(
    () => savePackNote(pack.id, { title: "x", text: "y" }, crypto.randomUUID()),
    /not found/,
  );
  assert.throws(() => savePackNote(pack.id, { title: "x", text: "y".repeat(1201) }));
  for (let index = 1; index < maxPackNotes; index += 1)
    savePackNote(pack.id, { title: `Note ${index}`, text: "Kept" });
  assert.throws(() => savePackNote(pack.id, { title: "One more", text: "Rejected" }), /up to/);
  deletePackNote(pack.id, note.id);
  assert.equal(getPack(pack.id).notes?.length, maxPackNotes - 1);
});
