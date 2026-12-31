import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { box, endless } from "../../tests/scripts.ts";
import { testEngine } from "../../tests/test-engine.ts";
import type { Place } from "../engine/client.ts";
import type { Engine } from "../engine/engine.ts";
import { serveEngine } from "../engine/http.ts";
import { publishDiscovery } from "../engine/library.ts";
import { protocol } from "../engine/protocol.ts";
import { install, loadOperations } from "./install.ts";
import { createRelay, listedTools, relayFacts } from "./relay.ts";
import { relaySetup } from "./small-relay.ts";

const operations = await loadOperations();
/** The relay written in Blood, to run these tests against it instead of the one here. */
const program = process.env.CATKIT_TEST_RELAY;

const served = new WeakSet<object>();
/** Gives an engine in this process an address, as the engine's own process does. */
async function serve(t: TestContext, engine: Engine, library: string) {
  if (served.has(engine)) return;
  served.add(engine);
  const { version, built } = install();
  const blender = { state: "idle" as const, workers: 0 };
  const health = () => ({ protocol, version, built, pid: process.pid, library, jobs: 0, blender });
  const server = await serveEngine(engine, { token: "test", health, stop: () => undefined });
  t.after(() => void server.close());
  const startedAt = new Date().toISOString();
  const { port } = server;
  publishDiscovery(library, {
    port,
    pid: process.pid,
    token: "test",
    protocol,
    version,
    built,
    startedAt,
  });
}

/** Connects a client to a relay that calls this engine. */
async function relayTo(
  t: TestContext,
  client: Client,
  engine: Pick<Engine, "call">,
  place: Place,
  owner?: string,
) {
  if (program) {
    await serve(t, engine as Engine, place.library);
    const facts = path.join(place.library, "mcp.json");
    fs.writeFileSync(facts, JSON.stringify(relayFacts(operations)));
    const env = { ...process.env, CATKIT_USER_DATA: place.userData } as Record<string, string>;
    const args = [relaySetup({ program, facts }, place, { owner })];
    await client.connect(new StdioClientTransport({ command: path.resolve(program), args, env }));
    return void t.after(() => client.close());
  }
  const server = createRelay({
    operations,
    owner,
    place,
    client: { call: ({ name }, request) => engine.call(name, request), close: async () => {} },
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
}

/** A client of a relay on a new library, or on another client's. */
async function connect(
  t: TestContext,
  options: {
    owner?: string | undefined;
    to?: ReturnType<typeof testEngine>;
  } = {},
) {
  const made = options.to ?? testEngine(t);
  const { engine, userData, library } = made;
  const client = new Client({ name: "tester", version: "1.0.0" });
  await relayTo(t, client, engine, { library, userData }, options.owner);
  const use = async (name: string, input: object = {}) =>
    (await client.callTool({ name, arguments: { ...input } })) as CallToolResult;
  return { made, engine, client, use };
}

const textOf = ({ content }: CallToolResult) =>
  content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
const dataOf = (result: CallToolResult) => JSON.parse(textOf(result)) as Record<string, any>;

test("the listed tools stay under 10,000 tokens and are enough to make a pack", async (t) => {
  const { client } = await connect(t);
  const { tools } = await client.listTools();
  const names = tools.map(({ name }) => name);
  for (const name of [
    "guide",
    "create_pack",
    "plan_models",
    "create_model",
    "refine_model",
    "build_models",
    "review",
    "submit_review",
    "arrange_playground",
    "set_playground_camera",
    "capture_playground",
    "build_release",
    "get_job",
    "find_tools",
    "call_tool",
  ])
    assert.ok(names.includes(name), name);
  assert.ok(tools.length <= 26, `${tools.length} tools`);
  // A field too big to show is still there by its name and type.
  const { description, inputSchema } = tools.find(({ name }) => name === "arrange_playground")!;
  for (const field of ["water", "lights", "postprocessing", "arrays"])
    assert.ok(JSON.stringify(inputSchema.properties![field]).length < 20, field);
  assert.match(description!, /find_tools \{ query: "arrange_playground\.reseat" \}/);
  // JSON like this is about 4 characters a token; 3 leaves room for other tokenizers.
  const tokens = JSON.stringify(tools).length / 3;
  assert.ok(tokens < 10_000, `about ${Math.round(tokens)} tokens`);
  for (const { name, inputSchema, annotations } of listedTools(operations, true)) {
    assert.equal(inputSchema.type, "object", name);
    const json = JSON.stringify(inputSchema);
    // Clients send names for IDs, and some refuse tuples and null types.
    assert.doesNotMatch(json, /uuid|prefixItems|"null"/, name);
    if (name !== "call_tool") assert.ok(annotations, name);
  }
});

test("what only a person decides is never offered, not even by name", async (t) => {
  const { use } = await connect(t);
  for (const name of ["approve_review", "change_setting", "delete_pack"]) {
    assert.ok(!listedTools(operations, true).some((tool) => tool.name === name), name);
    for (const result of [await use(name), await use("call_tool", { name, input: {} })]) {
      assert.equal(result.isError, true);
      assert.match(textOf(result), /has no tool/);
    }
  }
  assert.match(textOf(await use("find_tools", { query: "approve" })), /^(?!.*"approve").*$/s);
});

test("find_tools finds by words and describes by name; call_tool runs what it found", async (t) => {
  const { use } = await connect(t);
  const found = dataOf(await use("find_tools", { query: "palette colours" }));
  assert.ok(found.tools.length <= 10);
  assert.ok(found.tools.some((tool: { name: string }) => tool.name === "project_palette"));
  // A page is found by what its sections are about too.
  const sockets = dataOf(await use("find_tools", { query: "empty marker attach snap socket" }));
  assert.equal(sockets.guide[0].topic, "kits");
  const exact = dataOf(await use("find_tools", { query: "manage_playground_scene" }));
  assert.equal(exact.input.action, '"create"|"duplicate"|"rename"');
  // Several at once, a big field by itself, and all of it short enough to read.
  const several = await use("find_tools", { query: "arrange_playground, edit_model review_view" });
  assert.deepEqual(
    dataOf(several).tools.map(({ name }: { name: string }) => name),
    ["arrange_playground", "edit_model", "review_view"],
  );
  assert.ok(textOf(several).length < 12_000, `${textOf(several).length} characters`);
  const environment = dataOf(await use("find_tools", { query: "arrange_playground.environment" }));
  assert.match(environment.input, /sunAzimuth\?: number -180 to 180 \(Degrees around Y/);
  assert.equal(
    dataOf(await use("find_tools", { query: "polyhaven_search" })).annotations.openWorldHint,
    true,
  );
  await use("create_pack", { name: "Market" });
  const listed = await use("call_tool", { name: "list_claims", input: { packId: "Market" } });
  assert.deepEqual(dataOf(listed), { claims: [] });
  // Some clients send a nested object as its text.
  const asText = await use("call_tool", { name: "list_claims", input: '{"packId":"Market"}' });
  assert.deepEqual(dataOf(asText), { claims: [] });
});

test("the guide explains CatKit, lists its skills and reads them, and nothing else", async (t) => {
  const { use } = await connect(t);
  const guide = textOf(await use("guide"));
  assert.match(guide, /- foliage: /);
  assert.match(guide, /- planning: /);
  assert.match(textOf(await use("guide", { topic: "foliage" })), /# Foliage/);
  const escape = await use("guide", { topic: "foliage", file: "../../start.md" });
  assert.equal(escape.isError, true);
  assert.match(textOf(await use("guide", { topic: "planing" })), /Nearest: planning/);
});

test("a result carries its picture, and the files' paths for other tools", async (t) => {
  const { use } = await connect(t);
  await use("create_pack", { name: "Market" });
  await use("plan_models", { packId: "Market", models: [{ name: "Barrel", brief: "" }] });
  const built = await use("create_model", {
    packId: "Market",
    modelId: "Barrel",
    note: "First",
    code: box(),
  });
  assert.equal(built.isError, undefined);
  assert.deepEqual(
    built.content.map(({ type }) => type),
    ["text", "image"],
  );
  assert.match(dataOf(built).images[0], /\.png$/);
  const failed = await use("refine_model", {
    packId: "Market",
    modelId: "Barrel",
    note: "Wider",
    edits: [{ oldText: "crate()", newText: "crate(2)" }],
  });
  assert.equal(failed.isError, true);
  assert.match(textOf(failed), /oldText was not found/);
});

test("pictures too big for one reply stay files, and the reply says which", async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-test-"));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const images = [2, 5, 1].map((size, index) => {
    const file = path.join(folder, `${index}.png`);
    fs.writeFileSync(file, Buffer.alloc(size * 1024 * 1024));
    return { path: file, mimeType: "image/png" };
  });
  const client = new Client({ name: "tester", version: "1.0.0" });
  const call = async () => ({ ok: true as const, result: { data: { done: true }, images } });
  await relayTo(t, client, { call }, { library: folder, userData: folder });
  const result = (await client.callTool({ name: "create_pack", arguments: {} })) as CallToolResult;
  assert.equal(result.content.length, 3);
  assert.match(dataOf(result).warning, /Only 2 of the 3 files.*number 2\./);
});

test("calls of one client are one owner, named after it", async (t) => {
  const { use, engine } = await connect(t);
  await use("create_pack", { name: "Market" });
  await use("claim", { packId: "Market", note: "Mine" });
  const { claims } = dataOf(await use("call_tool", { name: "list_claims", input: {} }));
  assert.match(claims[0].owner, /^tester-[0-9a-f]{4}$/);
  const refused = await engine.call("update_pack", {
    input: { packId: "Market", style: "Other" },
    owner: "someone",
    cwd: os.tmpdir(),
  });
  assert.ok(!refused.ok && refused.error.code === "claimed");
});

test("a client that connects again gets the first answer to what it already asked", async (t) => {
  // A relay's client has a new name each time, unless --as or CATKIT_AGENT gives it one.
  for (const owner of [undefined, "ada"]) {
    const first = await connect(t, { owner });
    const again = () => connect(t, { owner, to: first.made });
    await first.use("create_pack", { name: "Market" });
    await first.use("plan_models", { packId: "Market", models: [{ name: "Gate", brief: "" }] });
    const build = {
      packId: "Market",
      modelId: "Gate",
      note: "First",
      code: box(),
      requestId: "build",
    };
    const built = await first.use("create_model", build);
    const repeated = await (await again()).use("create_model", build);
    assert.deepEqual(dataOf(repeated), { ...dataOf(built), repeat: true });
    assert.deepEqual(repeated.content[1], built.content[1]);
    const arrange = {
      packId: "Market",
      additions: [{ modelId: "Gate", position: [0, 0, 0] }],
      requestId: "once",
    };
    const done = dataOf(await first.use("arrange_playground", arrange));
    assert.equal(done.objectCount, 1);
    assert.deepEqual(dataOf(await (await again()).use("arrange_playground", arrange)), {
      ...done,
      repeat: true,
    });
    // A job that goes on, and one that was stopped, say so as well.
    const slow = {
      ...build,
      modelId: "Gate",
      code: endless,
      rebuild: true,
      requestId: "slow",
      waitSeconds: 0,
    };
    await first.use("call_tool", { name: "refine_model", input: slow });
    const asked = () => again().then(({ use }) => use("refine_model", slow));
    const { jobId, repeat } = dataOf(await asked());
    assert.equal(repeat, true);
    await first.use("call_tool", { name: "cancel_job", input: { jobId } });
    const stopped = dataOf(await asked());
    assert.deepEqual([stopped.error.code, stopped.repeat], ["cancelled", true]);
  }
});
