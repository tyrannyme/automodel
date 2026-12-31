import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { unzipSync } from "fflate";
import type { Pack } from "../shared/pack.ts";
import {
  addModel,
  addRevision,
  copyFromPack,
  createPack,
  exportBackup,
  getPack,
  packFile,
  removeCapture,
  restoreBackup,
  saveCapture,
  updateModel,
  updatePack,
  updateScene,
} from "./store.ts";
import { addRemark } from "./remarks.ts";

// Packs made when the app had a chat hold its conversations. Nothing reads them any more, and
// nothing may lose them.

const fixture = fs.readFileSync(new URL("../../fixtures/lantern.glb", import.meta.url));

function library(t: TestContext) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-old-chats-"));
  const previous = process.env.CATKIT_DATA_DIR;
  process.env.CATKIT_DATA_DIR = path.join(directory, "library");
  t.after(() => {
    if (previous === undefined) delete process.env.CATKIT_DATA_DIR;
    else process.env.CATKIT_DATA_DIR = previous;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return directory;
}

const manifest = (packId: string) => packFile(packId, "pack.json");
const read = (packId: string): Pack => JSON.parse(fs.readFileSync(manifest(packId), "utf8"));

/** A pack as an app with a chat left it. */
function oldPack() {
  const pack = createPack("Old market");
  const model = addModel(pack.id, "Lantern");
  addRevision(pack.id, model.id, fixture, "blender", "First");
  const at = "2026-11-02T10:00:00.000Z";
  const thread = (id: string, scope: object, text: string) => ({
    id,
    title: "Ünïcode \u2028 title",
    scope,
    createdAt: at,
    updatedAt: at,
    sessionId: "session-1",
    chat: [
      { id: "event-1", role: "user", text, createdAt: at, turnId: "turn-1" },
      { id: "event-2", role: "assistant", text: "", createdAt: at },
    ],
    usageByTurn: [{ turnId: "turn-1", steps: [{ inputTokens: 10, outputTokens: 1 }] }],
    archived: true,
    somethingOlder: { nested: [1, 2.5, null, "x"] },
  });
  const chat = {
    annotations: ["annotations/11111111-1111-4111-8111-111111111111.png"],
    chatImages: ["chat-images/22222222-2222-4222-8222-222222222222.png"],
    threads: [
      thread(pack.id, { kind: "pack" }, "Make a lantern"),
      thread("33333333-3333-4333-8333-333333333333", { kind: "model", itemId: model.id }, "Taller"),
    ],
    activeThreadId: "33333333-3333-4333-8333-333333333333",
    workCheckpoint: {
      objective: "A market",
      completed: ["lantern"],
      next: ["stall"],
      issues: [],
      updatedAt: at,
    },
  };
  const saved = read(pack.id);
  const revision = { ...saved.models[0]!.revisions[0]!, threadId: pack.id, turnId: "turn-1" };
  const models = [{ ...saved.models[0]!, revisions: [revision] }];
  fs.writeFileSync(manifest(pack.id), JSON.stringify({ ...saved, models, ...chat }));
  const files = {
    [`chat-memory/${pack.id}/main/2026-11-02.jsonl`]: Buffer.from('{"text":"Two tones"}\n'),
    [`chat-memory/${pack.id}/notes.json`]: Buffer.from('{"tones":"two"}'),
    [chat.annotations[0]!]: Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]),
    [chat.chatImages[0]!]: Buffer.from([0x89, 0x50, 0x4e, 0x47, 2]),
  };
  for (const [name, bytes] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(packFile(pack.id, name)), { recursive: true });
    fs.writeFileSync(packFile(pack.id, name), bytes);
  }
  return { id: pack.id, modelId: model.id, chat, revision, files };
}

test("a pack with conversations opens, and every edit leaves them as they were", (t) => {
  library(t);
  const { id, modelId, chat, revision, files } = oldPack();
  assert.equal(getPack(id).name, "Old market");
  const edits: Record<string, () => unknown> = {
    "a new model": () => addModel(id, "Stall"),
    "a new version": () => addRevision(id, modelId, fixture, "blender", "Second"),
    "a changed model": () => updateModel(id, modelId, { name: "Tall lantern" }),
    "a changed pack": () => updatePack(id, { name: "Market" }),
    "a changed scene": () =>
      updateScene(id, getPack(id).scenes[0]!.id, (scene) => {
        scene!.lighting = "dusk";
        return { scene: scene!, result: undefined };
      }),
    "a capture come and gone": () => {
      const [capture] = saveCapture(id, Buffer.from("image").toString("base64")).captures;
      removeCapture(id, capture!);
    },
    "a remark": () => addRemark(id, { text: "Two tones" }),
    "models copied out of it": () =>
      copyFromPack(createPack("Harbour").id, id, { modelIds: [modelId] }),
  };
  for (const [what, edit] of Object.entries(edits)) {
    edit();
    const saved = read(id);
    for (const field of Object.keys(chat) as (keyof typeof chat)[])
      assert.equal(JSON.stringify(saved[field]), JSON.stringify(chat[field]), `${what}: ${field}`);
    assert.equal(
      JSON.stringify(saved.models.find((item) => item.id === modelId)!.revisions[0]),
      JSON.stringify(revision),
      what,
    );
    for (const [name, bytes] of Object.entries(files))
      assert.deepEqual(fs.readFileSync(packFile(id, name)), bytes, `${what}: ${name}`);
  }
});

test("a backup carries the conversations, and brings them back", async (t) => {
  const directory = library(t);
  const { id, chat, files } = oldPack();
  const backup = path.join(directory, "market.zip");
  await exportBackup(id, backup);
  const zipped = unzipSync(fs.readFileSync(backup));
  for (const [name, bytes] of Object.entries(files))
    assert.deepEqual(Buffer.from(zipped[name]!), bytes, name);
  const restored = await restoreBackup(backup);
  // The first conversation has its pack's ID, which is new; a session belongs to its computer.
  const expected = chat.threads.map((thread, index) => ({
    ...thread,
    id: index ? thread.id : restored.id,
    sessionId: null,
  }));
  assert.deepEqual(read(restored.id).threads, expected);
  for (const field of ["annotations", "chatImages", "activeThreadId", "workCheckpoint"] as const)
    assert.deepEqual(read(restored.id)[field], chat[field], field);
  assert.deepEqual(
    fs.readFileSync(packFile(restored.id, `chat-memory/${restored.id}/notes.json`)),
    files[`chat-memory/${id}/notes.json`],
  );
});

test("a new pack has no conversations", (t) => {
  library(t);
  const { id } = createPack("Harbour");
  addModel(id, "Boat");
  assert.ok(!("threads" in read(id)) && !("activeThreadId" in read(id)));
});
