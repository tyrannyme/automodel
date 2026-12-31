import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { children } from "../../tests/shell.ts";
import { box, broken, endless } from "../../tests/scripts.ts";
import { holdScripts, testEngine, until } from "../../tests/test-engine.ts";
import { ensureSamplePack, getPack } from "../main/store.ts";
import { reservePack } from "../main/pack-deletion.ts";

const build = (model: string, code = box(), more: object = {}) => ({
  packId: "Market",
  modelId: model,
  note: "First",
  code,
  ...more,
});

async function market(
  t: Parameters<typeof testEngine>[0],
  names = ["Barrel", "Crate"],
  options: Parameters<typeof testEngine>[1] = {},
) {
  const engine = testEngine(t, options);
  const { packId } = await engine.ok("create_pack", { name: "Market" });
  const { planned } = await engine.ok("plan_models", {
    packId,
    models: names.map((name) => ({ name, brief: `A ${name}` })),
  });
  const ids = Object.fromEntries(
    (planned as { name: string; id: string }[]).map(({ name, id }) => [name, id]),
  );
  return { ...engine, packId: packId as string, ids };
}

test("a build saves a version, its picture as a file, and the job that made it", async (t) => {
  const { call, packId, ids } = await market(t);
  const reply = await call("create_model", build("barrel"));
  assert.ok(reply.ok && "result" in reply, JSON.stringify(reply));
  const { data, images } = reply.result;
  assert.equal((data as { modelId: string }).modelId, ids.Barrel);
  assert.equal(images?.length, 1);
  assert.ok(path.isAbsolute(images![0]!.path) && fs.existsSync(images![0]!.path));
  const [revision] = getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions;
  assert.equal(revision!.jobId, reply.jobId);
});

test("a rebuild can make the first version and then replace its script", async (t) => {
  const { ok, fails } = await market(t);
  const rebuild = build("Barrel", box(), { rebuild: true, preview: false });
  const refine = "refine_model";
  await fails(refine, build("Barrel"));
  await fails(refine, { ...rebuild, edits: [] });
  await fails(refine, { ...rebuild, expectedSelectedRevisionId: crypto.randomUUID() });
  const first = await ok(refine, rebuild);
  assert.equal(first.revisionCount, 1);
  assert.equal(first.parentRevisionId, undefined);
  const second = await ok(refine, { ...rebuild, code: box(0.6) });
  assert.equal(second.revisionCount, 2);
  assert.equal(second.parentRevisionId, first.revisionId);
  assert.equal(second.scriptBase, "empty");
});

test("pack deletion requires its exact name and saves a restorable backup first", async (t) => {
  const { ok, fails, packId, library } = await market(t);
  const remove = { packId, confirm: "Market" };
  const { revisionId } = await ok("create_model", build("Crate"));
  assert.equal((await fails("delete_pack", { packId })).code, "bad_input");
  assert.equal((await fails("delete_pack", { ...remove, confirm: "market" })).code, "bad_input");
  assert.equal(getPack(packId).name, "Market");
  const { file } = await ok("delete_pack", remove);
  assert.equal(fs.existsSync(path.join(library, "packs", packId)), false);
  ensureSamplePack("no fixtures");
  assert.equal((await ok("list_packs")).packs.length, 0);
  const restored = await ok("restore_pack", { file });
  const pack = getPack(restored.packId);
  assert.equal(pack.name, "Market");
  assert.equal(pack.models.find((model) => model.name === "Crate")?.selectedRevisionId, revisionId);
});

test("claims, studio releases, jobs and failed backups leave the pack in place", async (t) => {
  const { ok, fails, call, running, packId, library } = await market(t);
  const remove = () => fails("delete_pack", { packId, confirm: "Market" });
  await ok("claim", { packId, models: ["Crate"], note: "Fixing the lid" });
  assert.match((await remove()).message, /ada.*Fixing the lid/);
  await ok("release_claims", { packId });
  const end = reservePack(library, packId);
  try {
    assert.match((await remove()).message, /studio release/);
  } finally {
    end();
  }
  const release = holdScripts(t);
  const { jobId } = running(await call("create_model", build("Crate", box(), { waitSeconds: 0 })));
  try {
    assert.ok((await remove()).message.includes(jobId));
  } finally {
    release();
  }
  await ok("get_job", { jobId });
  fs.writeFileSync(path.join(library, "deleted-packs"), "occupied");
  await remove();
  assert.equal(getPack(packId).name, "Market");
});

test("a backup makes the folder it goes in, and a restore says which file isn't there", async (t) => {
  const { ok, fails, packId } = await market(t);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { file } = await ok("backup_pack", { packId, to: path.join(folder, "old", "market.zip") });
  assert.equal((await ok("restore_pack", { file })).name, "Market");
  const missing = path.join(folder, "nope.zip");
  const error = await fails("restore_pack", { file: missing });
  assert.equal(error.code, "not_found");
  assert.equal(error.message, `There is no file ${missing}.`);
});

test("of two backups to one file at the same time, one is kept and the other says so", async (t) => {
  const { call, ok, packId } = await market(t);
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const input = { packId, to: path.join(folder, "market.zip") };
  const replies = await Promise.all([call("backup_pack", input), call("backup_pack", input)]);
  const problems = replies.flatMap((reply) => (reply.ok ? [] : [reply.error.code]));
  assert.deepEqual(problems, ["conflict"], JSON.stringify(replies));
  await ok("backup_pack", { ...input, overwrite: true });
  assert.deepEqual(fs.readdirSync(folder), ["market.zip"]);
});

test("a script that fails saves nothing and says why", async (t) => {
  const { fails, ok, packId, ids } = await market(t);
  const error = await fails("create_model", build("Barrel", broken));
  assert.equal(error.code, "failed");
  assert.match(error.message, /There is no wood on its own/);
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions.length, 0);
  await ok("create_model", build("Barrel"));
});

test("a script that dies or never ends says so, and the next job works", async (t) => {
  const { call, fails, ok, running } = await market(t);
  const { jobId } = running(
    await call("create_model", build("Barrel", endless, { waitSeconds: 0 })),
  );
  const child = await until(() => {
    // The program that lists them is one too, each time another.
    const again = children(process.pid);
    return children(process.pid).find((pid) => again.includes(pid));
  });
  process.kill(child, "SIGKILL");
  assert.match((await fails("get_job", { jobId })).message, /Flesh ended without an answer/);
  const slow = await fails("create_model", build("Barrel", endless, { timeoutSeconds: 1 }));
  assert.equal(slow.code, "script_timeout");
  assert.match(slow.next!, /timeoutSeconds/);
  await ok("create_model", build("Barrel"));
});

test("names resolve everywhere an ID goes, and say what is near when they don't", async (t) => {
  const { ok, fails, packId, ids } = await market(t, ["Barrel", "Crate"]);
  await ok("plan_models", {
    packId: "market",
    models: [{ name: "Barrel", brief: "", folder: "Kitchen" }],
  });
  const twice = await fails("pack_context", { packId, modelId: "Barrel" });
  assert.equal(twice.code, "ambiguous");
  assert.equal((twice.details!.candidates as unknown[]).length, 2);
  const inFolder = await ok("pack_context", { packId, modelId: "kitchen/barrel" });
  assert.notEqual(JSON.stringify(inFolder).includes(ids.Barrel!), true);
  const missing = await fails("pack_context", { packId, modelId: "Crat" });
  assert.equal(missing.code, "not_found");
  assert.match(missing.message, /Nearest: Crate/);
  assert.equal((await fails("pack_context", { packId: "Markt" })).code, "not_found");
});

test("a name that only exports alike is not found, in any script", async (t) => {
  const { ok, fails } = testEngine(t);
  const long = "x".repeat(80);
  const names = ["箱1", "Ящик", "Café table", "Market stall", `${long}a`];
  await ok("create_pack", { name: "森" });
  const { planned } = await ok("plan_models", {
    packId: "森",
    models: names.map((name) => ({ name, brief: name })),
  });
  // Where the name can't be the file's, the plan says so before anything is built.
  assert.deepEqual(
    planned.map(({ exportsAs }: { exportsAs?: string }) => exportsAs),
    ["1.glb", "model.glb", "cafe-table.glb", undefined, undefined],
  );
  for (const wanted of ["樽1", "樽", "Cafe table", "market-stall", `${long}b`]) {
    const missing = await fails("edit_model", { packId: "森", modelId: wanted, brief: "wrong" });
    assert.equal(missing.code, "not_found", wanted);
    assert.ok((missing.details!.candidates as unknown[]).length);
  }
  assert.equal((await fails("pack_context", { packId: "雨" })).code, "not_found");
  for (const [index, name] of names.entries()) {
    // Accents typed as marks of their own are the same name.
    const given = { packId: "森", modelId: name.normalize("NFD").toUpperCase() };
    const { model } = await ok("pack_context", given);
    assert.deepEqual([model.id, model.brief], [planned[index].id, name]);
  }
});

test("a misspelt field or operation is refused by name", async (t) => {
  const { ok, fails } = await market(t);
  const field = await fails("update_pack", { packId: "Market", styl: "Chunky" });
  assert.equal(field.code, "bad_input");
  assert.match(field.message, /has no styl\. It takes packId, name, style/);
  assert.match((await fails("create_pak", {})).message, /Nearest: create_pack/);
  // Deep inside too, where it would otherwise vanish without a word.
  const planned = { name: "Vat", brief: "", acceptance: { size: { x: 1 } } };
  const deep = await fails("plan_models", { packId: "Market", models: [planned] });
  assert.match(deep.message, /no models\[0\]\.acceptance\.size\.x\. It takes width, depth, height/);
  const sized = { ...planned, acceptance: { size: { width: 1 }, maxMaterials: 2 } };
  await ok("plan_models", { packId: "Market", models: [sized] });
  const { model } = await ok("pack_context", { packId: "Market", modelId: "Vat" });
  assert.equal(model.acceptance.size.width, 1);
});

test("two agents who change one model: the second is told, and loses nothing", async (t) => {
  const { ok, call, packId, ids } = await market(t);
  await ok("create_model", build("Barrel"));
  // Both read the same version, then both send an edit before either has run.
  const release = holdScripts(t);
  const edit = (to: string, owner: string) =>
    call(
      "refine_model",
      {
        packId,
        modelId: "Barrel",
        note: to,
        edits: [{ oldText: "box(0.5", newText: `box(0.${to}` }],
      },
      owner,
    );
  const both = [edit("6", "ada"), edit("7", "bo")];
  release();
  const [first, second] = await Promise.all(both);
  assert.ok(first!.ok);
  assert.ok(!second!.ok && second!.error.code === "conflict", JSON.stringify(second));
  const model = getPack(packId).models.find(({ id }) => id === ids.Barrel)!;
  assert.equal(model.revisions.length, 2);
});

test("a claim keeps others off a model until its owner lets go", async (t) => {
  const { ok, fails } = await market(t);
  await ok("claim", { packId: "Market", models: ["Barrel"], note: "Reworking the hoops" }, "ada");
  const refused = await fails("create_model", build("Barrel"), "bo");
  assert.equal(refused.code, "claimed");
  assert.match(refused.message, /ada is working on this model: Reworking the hoops/);
  await ok("create_model", build("Crate"), "bo");
  await ok("create_model", build("Barrel"), "ada");
  await ok("release_claims", {}, "ada");
  await ok(
    "refine_model",
    { packId: "Market", modelId: "Barrel", note: "Again", code: box(0.6), rebuild: true },
    "bo",
  );
  assert.equal((await fails("claim", { packId: "Market" }, "shell")).code, "bad_input");
});

test("a long job gives its ID, and get_job what the call would have", async (t) => {
  const { call, running, ok } = await market(t, undefined, { places: 1 });
  const release = holdScripts(t);
  const first = running(await call("create_model", build("Barrel", box(), { waitSeconds: 0 })));
  const second = running(await call("create_model", build("Crate", box(), { waitSeconds: 0 })));
  const waiting = running(await call("get_job", { jobId: second.jobId, waitSeconds: 0 }));
  assert.equal(waiting.state, "queued");
  assert.equal(waiting.ahead, 1);
  assert.equal(
    running(await call("get_job", { jobId: first.jobId, waitSeconds: 0 })).state,
    "running",
  );
  release();
  const done = await call("get_job", { jobId: second.jobId });
  assert.ok(done.ok && "result" in done && done.result.images?.length === 1);
  await ok("get_job", { jobId: first.jobId });
  const { jobs } = await ok("list_jobs", { packId: "Market", state: "done" });
  assert.deepEqual(
    (jobs as { operation: string }[]).map(({ operation }) => operation),
    ["create_model", "create_model"],
  );
});

test("a cancelled job stops and frees its place in line", async (t) => {
  const { call, running, fails, ok, packId, ids } = await market(t, undefined, { places: 1 });
  const job = running(await call("create_model", build("Barrel", endless, { waitSeconds: 0 })));
  const queued = running(await call("create_model", build("Crate", box(), { waitSeconds: 0 })));
  assert.equal((await ok("cancel_job", { jobId: queued.jobId })).state, "cancelled");
  assert.equal((await ok("cancel_job", { jobId: job.jobId })).state, "cancelled");
  assert.equal((await fails("get_job", { jobId: job.jobId })).code, "cancelled");
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions.length, 0);
  await ok("create_model", build("Barrel"));
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Crate)!.revisions.length, 0);
});

test("the same requestId is done once, and answered twice", async (t) => {
  const { ok, fails, packId, ids } = await market(t);
  const request = build("Barrel", box(), { requestId: "mine-1" });
  const first = await ok("create_model", request);
  assert.deepEqual(await ok("create_model", request), first);
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions.length, 1);
  assert.equal((await fails("create_model", { ...request, note: "Other" })).code, "conflict");
  await ok("create_pack", { name: "Harbour", requestId: "mine-2" });
  await ok("create_pack", { name: "Harbour", requestId: "mine-2" });
  assert.equal((await ok("list_packs")).packs.length, 2);
});

test("a requestId gets its first answer whoever asks again, and the answer says so", async (t) => {
  const { call, ok, fails, open, packId } = await market(t);
  const gate = { packId, title: "Gate", text: "Open it", requestId: "once" };
  const first = await call("save_pack_note", gate, "client-1");
  assert.ok(first.ok && !("repeat" in first));
  // The same name after --as, another one without it, and the fields in another order.
  const { requestId, text, title, ...rest } = gate;
  for (const [input, owner] of [
    [gate, "client-1"],
    [gate, "client-2"],
    [{ requestId, text, title, ...rest }, "client-3"],
  ] as const)
    assert.deepEqual(await call("save_pack_note", input, owner), { ...first, repeat: true });
  // Also after the engine that did it.
  const next = open();
  t.after(() => next.close());
  const later = await next.call("save_pack_note", { input: gate, owner: "client-4", cwd: "/" });
  assert.deepEqual(later, { ...first, repeat: true });
  assert.equal(getPack(packId).notes!.length, 1);

  // Other input is a mistake of whoever used the name, and simply another request from others.
  const other = { ...gate, text: "Shut it" };
  assert.equal((await fails("save_pack_note", other, "client-1")).code, "conflict");
  assert.ok(!("repeat" in (await call("save_pack_note", other, "client-2"))));
  assert.equal(getPack(packId).notes!.length, 2);
  // So is another operation.
  await ok("create_pack", { name: "Harbour", requestId: "once" }, "client-5");
  // A name that can't be kept would be no promise.
  for (const requestId of [7, ""])
    assert.equal((await fails("create_pack", { name: "Quay", requestId })).code, "bad_input");
});

test("a claim stays its client's, however another names the request", async (t) => {
  const { ok, fails } = await market(t);
  const mine = { packId: "Market", models: ["Barrel"], note: "Mine", requestId: "1" };
  await ok("claim", mine, "ada");
  await ok("claim", mine, "ada");
  assert.equal((await fails("claim", mine, "bo")).code, "claimed");
  const crate = { packId: "Market", models: ["Crate"], requestId: "2" };
  await ok("claim", crate, "bo");
  const done = { requestId: "3" };
  assert.equal((await ok("release_claims", done, "ada")).released, 1);
  assert.equal((await ok("release_claims", done, "bo")).released, 1);
});

test("a request asked again while it runs, or by two at once, is one job", async (t) => {
  const { call, running, packId, ids } = await market(t);
  const release = holdScripts(t);
  const request = build("Barrel", box(), { requestId: "once", waitSeconds: 0 });
  const both = await Promise.all(
    ["client-1", "client-2"].map((owner) => call("create_model", request, owner)),
  );
  const later = await call("create_model", request, "client-3");
  const jobs = [...both, later].map((reply) => running(reply).jobId);
  assert.deepEqual(jobs, [jobs[0], jobs[0], jobs[0]]);
  assert.deepEqual(
    [...both, later].map(({ repeat }) => repeat),
    [undefined, true, true],
  );
  release();
  const waited = await call("create_model", { ...request, waitSeconds: 45 }, "client-4");
  assert.ok(waited.ok && "result" in waited && waited.result.images?.length === 1);
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions.length, 1);
});

test("a request that came to nothing runs again, unless only its connection broke", async (t) => {
  const { engine, call, fails, running, open, packId, ids } = await market(t);
  const request = build("Barrel", box(), { requestId: "once" });
  const failing = { ...request, code: broken, requestId: "fails" };
  await fails("create_model", failing, "client-1");
  const { id } = engine.jobs.list().find(({ requestId }) => requestId === "fails")!;
  const first = engine.jobs.read(id);
  // The connection asks what became of the call it had made.
  const asked = { input: failing, owner: "client-1", cwd: "/", resent: true };
  const resent = await engine.call("create_model", asked);
  assert.ok(!resent.ok && !resent.repeat);
  assert.equal(resent.jobId, id);
  assert.deepEqual(engine.jobs.read(id), first);
  // The caller asks for the work, from either client.
  const mine = await call("create_model", failing, "client-1");
  assert.ok(!mine.ok && !mine.repeat);
  assert.notEqual(engine.jobs.read(mine.jobId!).startedAt, first.startedAt);
  const theirs = await call("create_model", failing, "client-2");
  assert.ok(!theirs.ok && !theirs.repeat && theirs.jobId !== mine.jobId);

  // Cut short by its engine's end before it saved anything.
  const hanging = { ...request, code: endless, requestId: "cut", waitSeconds: 0 };
  running(await call("create_model", hanging, "client-1"));
  await engine.close();
  const next = open();
  t.after(() => next.close());
  const again = (resent: boolean) =>
    next.call("create_model", { input: hanging, owner: "client-1", cwd: "/", resent });
  const cut = await again(true);
  assert.ok(!cut.ok && cut.error.code === "interrupted");
  assert.ok("running" in (await again(false)));
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Barrel)!.revisions.length, 0);
});

test("a job cut short by a dead engine says so, with what it had saved", async (t) => {
  const { call, running, open, library, packId, ids } = await market(t);
  const built = await call("create_model", build("Crate"));
  assert.ok(built.ok && "result" in built);
  const cut = running(await call("create_model", build("Barrel", endless, { waitSeconds: 0 })));
  // As kill -9 leaves them: one job died after its version was saved, one before.
  const record = path.join(library, "jobs", `${built.jobId}.json`);
  const {
    finishedAt: _at,
    saved: _saved,
    result: _result,
    ...rest
  } = JSON.parse(fs.readFileSync(record, "utf8"));
  fs.writeFileSync(record, JSON.stringify({ ...rest, state: "running" }));
  const next = open();
  t.after(() => next.close());
  const ask = (jobId: string) => next.call("get_job", { input: { jobId }, owner: "ada", cwd: "/" });
  const kept = await ask(built.jobId!);
  assert.ok(!kept.ok);
  assert.equal(kept.error.code, "interrupted");
  assert.match(kept.error.next!, /don't repeat the call/);
  assert.equal((kept.error.details!.saved as { modelId: string }[])[0]!.modelId, ids.Crate);
  const lost = await ask(cut.jobId);
  assert.ok(!lost.ok);
  assert.match(lost.error.next!, /nothing was saved/);
  assert.equal(getPack(packId).models.find(({ id }) => id === ids.Crate)!.revisions.length, 1);
});

test("a script can be a file, by its path from the caller's folder", async (t) => {
  const { engine, ok, packId, library } = await market(t, ["Crate", "Barrel"]);
  const cwd = path.join(library, "with space");
  fs.mkdirSync(cwd);
  // As Notepad saves it, with a mark before the first letter.
  fs.writeFileSync(path.join(cwd, "crate.ts"), `\ufeff${box()}`);
  const call = async (name: string, input: object) => {
    const reply = await engine.call(name, { input: { packId, ...input }, owner: "a", cwd });
    assert.ok(reply.ok && "result" in reply, JSON.stringify(reply));
    return reply.result.data as Record<string, any>;
  };
  await call("pack_module", { name: "shared", code: "@crate.ts" });
  assert.match((await ok("pack_context", { packId, module: "shared" })).module.code, /^import/);
  assert.equal(
    (
      await call("build_models", {
        models: [
          { model: "Crate", code: "@crate.ts" },
          { model: "Barrel", code: `@${path.join(cwd, "crate.ts")}` },
        ],
      })
    ).built,
    2,
  );
  const missing = await engine.call("pack_module", {
    input: { packId, name: "shared", code: "@nowhere.ts" },
    owner: "a",
    cwd,
  });
  assert.ok(!missing.ok && missing.error.message.includes(path.join(cwd, "nowhere.ts")));
});

test("an edited model's answer is what changed, not its versions", async (t) => {
  const { ok, packId } = await market(t, ["Crate"]);
  await ok("create_model", { packId, modelId: "Crate", note: "First", code: box() });
  const { modelId, selectedRevisionId, ...edited } = await ok("edit_model", {
    packId,
    modelId: "Crate",
    folder: "Props",
    triangleBudget: 900,
  });
  assert.ok(modelId && selectedRevisionId);
  assert.deepEqual(edited, {
    name: "Crate",
    status: "in-progress",
    versions: 1,
    folder: "Props",
    triangleBudget: 900,
  });
});

test("a build uses the pack's only palette, and with two the one it names", async (t) => {
  const { ok, packId } = await market(t, ["Crate", "Barrel", "Post"]);
  const colors = [
    { name: "Wood", color: "#909090" },
    { name: "Iron", color: "#505050" },
  ];
  const palette = async (model: string) => {
    const { palettes, models } = getPack(packId);
    const { paletteId } = models.find(({ name }) => name === model)!.revisions.at(-1)!;
    return palettes!.find(({ id }) => id === paletteId)?.name;
  };
  await ok("project_palette", { packId, palette: { name: "Market", colors } });
  await ok("build_models", { packId, models: [{ model: "Crate", code: box() }] });
  assert.equal(await palette("Crate"), "Market");

  await ok("project_palette", { packId, palette: { name: "Night", colors } });
  await ok("build_models", {
    packId,
    models: [
      { model: "Crate", code: box() },
      { model: "Barrel", code: box(), paletteId: "Night" },
      { model: "Post", code: box() },
    ],
  });
  assert.equal(await palette("Crate"), "Market", "the one it was built with");
  assert.equal(await palette("Barrel"), "Night");
  assert.equal(await palette("Post"), undefined);
});

test("many builds in one call succeed or fail alone, with numbered previews", async (t) => {
  const names = Array.from({ length: 14 }, (_, index) => `Prop ${index + 1}`);
  const { call, ok, packId } = await market(t, names);
  const reply = await call("build_models", {
    packId,
    models: names.map((model, index) => ({ model, code: index === 2 ? broken : box() })),
  });
  assert.ok(reply.ok && "result" in reply, JSON.stringify(reply));
  const { data, images, passed } = reply.result;
  const { built, failed, models } = data as { built: number; failed: number; models: any[] };
  assert.deepEqual([built, failed, passed], [13, 1, false]);
  assert.equal(models[2].name, "Prop 3");
  assert.match(models[2].error.message, /There is no wood on its own/);
  assert.equal(images?.length, 2);
  assert.ok(JSON.stringify(data).length < 14 * 400, "short results");

  await ok("pack_module", {
    packId,
    name: "shared",
    code: "// Shared parts.\nexport const wide = 0.5;\n",
  });
  await ok("build_models", {
    packId,
    models: [
      { model: "Prop 1", code: `import { wide } from "shared";\n${box().replace("0.5", "wide")}` },
      { model: "Prop 2", code: `import { wide } from "shared";\n${box().replace("0.5", "wide")}` },
    ],
  });
  const none = await ok("build_models", { packId, module: "shared" });
  assert.equal(none.built, 0);
  const edited = await ok("pack_module", {
    packId,
    name: "shared",
    edits: [{ oldText: "0.5", newText: "0.6" }],
  });
  assert.match(edited.next, /build_models \{ module: "shared" \}/);
  assert.equal((await ok("workspace_status", { packId })).outdatedModules[0].models, 2);
  const one = await ok("build_models", { packId, module: "shared", only: ["Prop 2"] });
  assert.deepEqual(
    one.models.map(({ name }: { name: string }) => name),
    ["Prop 2"],
  );
  assert.equal((await ok("build_models", { packId, module: "shared" })).built, 1);
  assert.match(
    ((await call("build_models", { packId, module: "sharde" })) as any).error.message,
    /No module/,
  );
});

test("a model that fails its checks is saved, and the answer is no", async (t) => {
  const { call, ok, packId } = await market(t);
  const acceptance = { size: { width: 4, depth: 4, height: 4 } };
  await ok("edit_model", { packId, modelId: "Crate", acceptance });
  const one = await call("create_model", build("Crate"));
  assert.ok(one.ok && "result" in one, JSON.stringify(one));
  assert.equal(one.result.passed, false);
  assert.equal((one.result.data as Record<string, any>).checks.status, "fail");
  const code = box();
  const many = await call("build_models", {
    packId,
    models: [
      { model: "Crate", code },
      { model: "Barrel", code },
    ],
  });
  assert.ok(many.ok && "result" in many, JSON.stringify(many));
  assert.equal(many.result.passed, false);
  const { built, failed, checksFailed } = many.result.data as Record<string, number>;
  assert.deepEqual([built, failed, checksFailed], [2, 0, 1]);
  assert.equal(getPack(packId).models.find(({ name }) => name === "Crate")!.revisions.length, 2);
  const fine = await call("refine_model", build("Barrel", box(0.6), { rebuild: true }));
  assert.ok(fine.ok && "result" in fine, JSON.stringify(fine));
  assert.notEqual(fine.result.passed, false);
});

test("bulk work says how far it is, without waiting for its end", async (t) => {
  const { call, ok, running, packId } = await market(t, ["One", "Two", "Three"]);
  const release = holdScripts(t, "// last");
  const models = ["One", "Two", "Three"].map((model, index) => ({
    model,
    code: index === 2 ? `// last\n${box()}` : box(),
  }));
  const { jobId } = running(await call("build_models", { packId, models, waitSeconds: 0 }));
  const now = async () => running(await call("job_state", { jobId }));
  // The first two are drawn at the same time, so either can be the last one done.
  const two = /^2 of 3: (One|Two)$/;
  for (let tries = 0; !two.test((await now()).progress ?? "") && tries < 200; tries += 1)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match((await now()).progress!, two);
  const [job] = (await ok("list_jobs")).jobs;
  assert.match(job.progress, two);
  release();
  assert.equal((await ok("get_job", { jobId })).built, 3);
  assert.equal((await ok("job_state", { jobId })).built, 3);
});
