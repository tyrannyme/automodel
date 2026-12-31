import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { testEngine } from "../../tests/test-engine.ts";
import { makeLibrary, readDiscovery } from "./library.ts";

// What CatKit keeps beside the packs: settings and jobs.

test("damaged settings are named and kept, and a setting a newer CatKit added survives", async (t) => {
  const { ok, fails, userData } = testEngine(t);
  const file = path.join(userData, "settings.json");
  for (const text of ["", "{", '{"review":{"by":"nobody"}}']) {
    fs.writeFileSync(file, text);
    for (const error of [
      await fails("settings"),
      await fails("change_setting", { name: "review.by", value: "person" }),
    ]) {
      assert.equal(error.code, "damaged");
      assert.match(error.message, /settings\.json can't be read/);
      assert.match(error.next!, /Correct that file/);
    }
    assert.equal(fs.readFileSync(file, "utf8"), text);
  }
  const newer = { sounds: { on: true }, review: { by: "off", from: "stills" } };
  fs.writeFileSync(file, JSON.stringify(newer));
  await ok("change_setting", { name: "review.by", value: "person" });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    ...newer,
    review: { by: "person", from: "stills" },
  });
});

test("a damaged record of a finished job doesn't run its request again", async (t) => {
  const { engine, open, ok, library } = testEngine(t);
  const given = { name: "Market", requestId: "mine-1" };
  await ok("create_pack", given);
  const jobs = path.join(library, "jobs");
  const [name] = fs.readdirSync(jobs);
  const file = path.join(jobs, name!);
  for (const text of ["", "{", "null", '{"id":"another"}']) {
    fs.writeFileSync(file, text);
    // Both the engine that ran it and the next one, which knows only the file.
    const next = open();
    for (const { call } of [engine, next]) {
      const reply = await call("create_pack", { input: given, owner: "ada", cwd: "/" });
      assert.ok(!reply.ok);
      assert.equal(reply.error.code, "damaged");
      assert.match(reply.error.message, /What became of this job is unknown.*can't be read/);
      assert.match(reply.error.next!, /See first what is in the pack/);
      const listed = await call("list_packs", { input: {}, owner: "ada", cwd: "/" });
      assert.ok(listed.ok && "result" in listed);
      assert.equal((listed.result.data as { packs: unknown[] }).packs.length, 1);
    }
    await next.close();
    assert.equal(fs.readFileSync(file, "utf8"), text);
  }
});

test("a job cut short whose work can't be told from the pack doesn't claim that it did nothing", async (t) => {
  const { open, ok, library } = testEngine(t);
  const given = { name: "Market", requestId: "mine-1" };
  await ok("create_pack", given);
  const jobs = path.join(library, "jobs");
  const file = path.join(jobs, fs.readdirSync(jobs)[0]!);
  // As kill -9 leaves it when the pack is made and the record isn't finished.
  const { finishedAt: _at, result: _result, ...record } = JSON.parse(fs.readFileSync(file, "utf8"));
  fs.writeFileSync(file, JSON.stringify({ ...record, state: "running" }));
  const next = open();
  t.after(() => next.close());
  const reply = await next.call("create_pack", { input: given, owner: "ada", cwd: "/" });
  assert.ok(!reply.ok);
  assert.equal(reply.error.code, "interrupted");
  assert.match(reply.error.next!, /it may be done/);
});

test("an engine that runs while a newer CatKit takes the library over stops answering for it", async (t) => {
  const { ok, fails, library } = testEngine(t);
  await ok("create_pack", { name: "Market" });
  fs.writeFileSync(path.join(library, "library.json"), '{"format":2}');
  for (const [name, input] of [
    ["list_packs", {}],
    ["create_pack", { name: "Harbour" }],
  ] as const) {
    const error = await fails(name, input);
    assert.equal(error.code, "missing");
    assert.match(error.message, /newer CatKit/);
    assert.match(error.next!, /Update CatKit/);
  }
});

test("a pack that can't be read is named by list_packs and wherever it is asked for", async (t) => {
  const { ok, fails, library } = testEngine(t);
  await ok("create_pack", { name: "Harbour" });
  const { packId } = await ok("create_pack", { name: "Market" });
  fs.writeFileSync(path.join(library, "packs", packId, "pack.json"), "{");
  const listed = await ok("list_packs", { query: "market" });
  assert.deepEqual(listed.packs, []);
  assert.equal(listed.unreadable.length, 1);
  assert.equal(listed.unreadable[0].packId, packId);
  assert.match(listed.unreadable[0].error, /pack\.json can't be read: it isn't valid JSON/);
  assert.match(listed.unreadable[0].next, /restore a backup/);
  const byId = await fails("pack_context", { packId });
  assert.equal(byId.code, "damaged");
  assert.match(byId.message, /pack\.json can't be read/);
  const byName = await fails("pack_context", { packId: "Market" });
  assert.equal(byName.code, "not_found");
  assert.match(byName.message, /1 pack in this library can't be read, and may be it/);
  assert.match(byName.next!, /list_packs says/);

  // However many there are, the answer stays short.
  for (let index = 0; index < 300; index += 1) {
    const folder = path.join(library, "packs", crypto.randomUUID());
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, "pack.json"), "{");
  }
  const many = await ok("list_packs");
  assert.equal(many.unreadable.length, 10);
  assert.equal(many.moreUnreadable, 291);
  assert.ok(JSON.stringify(many).length < 6_000);
});

test("a file Windows is replacing or deleting is asked for again, not called unreadable", (t) => {
  const { library } = testEngine(t);
  const file = path.join(library, "engine.json");
  const read = fs.readFileSync;
  let refusals = 3;
  t.mock.method(fs, "readFileSync", (...args: Parameters<typeof read>) => {
    if (args[0] === file && refusals-- > 0)
      throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
    return read(...args);
  });
  // Deleted by the time it can be opened.
  assert.equal(readDiscovery(library), undefined);
  assert.equal(refusals, -1);
  fs.writeFileSync(file, '{"pid": 7}');
  refusals = 3;
  assert.equal(readDiscovery(library)?.pid, 7);
});

test("a library that can't be there is refused at once", (t) => {
  const { library } = testEngine(t);
  const file = path.join(library, "notes.txt");
  fs.writeFileSync(file, "");
  for (const place of [file, path.join(file, "library")]) {
    assert.throws(() => makeLibrary(place), {
      code: "bad_input",
      message: /notes\.txt.* is a file/,
    });
    if (process.platform !== "win32")
      assert.throws(() => readDiscovery(place), { code: "bad_input" });
  }
  // Node's own recursive mkdir never returns from this one.
  if (process.platform === "linux")
    assert.throws(() => makeLibrary("/proc/nope/library"), {
      code: "failed",
      message: /can't write/,
    });
  const deep = path.join(library, "a", "b");
  makeLibrary(deep);
  makeLibrary(deep);
  assert.ok(fs.statSync(deep).isDirectory());
});
