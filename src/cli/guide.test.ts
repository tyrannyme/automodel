import assert from "node:assert/strict";
import { test } from "node:test";
import { box } from "../../tests/scripts.ts";
import { shell } from "../../tests/shell.ts";

test("an agent is told how to write Flesh scripts, and of no other way", async (t) => {
  const { run, relay } = shell(t);
  const topics = ["", "flesh", "kits", "light", "planning", "releases", "review", "together"];
  const [help, ...pages] = await Promise.all(
    [["model", "build", "--help"], ...topics.map((topic) => ["guide", topic].filter(Boolean))].map(
      async (words) => (await run(...words)).out,
    ),
  );
  const { client } = await relay();
  const { tools } = await client.listTools();
  const said = [help, ...pages, client.getInstructions(), JSON.stringify(tools)].join("\n");
  assert.match(help!, /TypeScript/);
  assert.doesNotMatch(said, /Blender Python|catkit_[a-z]+\(|\bbpy\b|guide helpers|blender_[a-z]/);
  // Flesh's own guide follows CatKit's page, and names its other pages as topics.
  assert.match(pages[1]!, /market_parts[^]*`box\(/);
  assert.match(pages[1]!, /`catkit guide gardener`/);
  assert.match((await run("guide", "gardener")).out, /export default/);
  assert.match((await run("guide", "moving")).out, /moving\(/);
});

test("a tool goes by the name it had, in a shell and over MCP, and is listed by its new one", async (t) => {
  const { run, relay } = shell(t);
  const { client, use } = await relay();
  await use("create_pack", { name: "Market" });
  await use("plan_models", { packId: "Market", models: [{ name: "Crate", brief: "" }] });
  const crate = { packId: "Market", modelId: "Crate" };
  await use("blender_create_model", { ...crate, note: "First", code: box() });
  const old = (name: string, input: object) =>
    run("tool", name, "--input", JSON.stringify({ ...crate, ...input }));
  const refined = await old("blender_refine_model", {
    note: "Wider",
    edits: [{ oldText: "box(0.5", newText: "box(0.6" }],
  });
  assert.equal(refined.json().geometry.bounds.size[0], 0.6, refined.out);
  const code = `import model, { parts } from "model";\nconsole.log(Object.keys(model));`;
  assert.match((await old("blender_query_model", { code })).out, /Body/);
  assert.equal((await old("blender_inspect_model", { view: "front" })).code, 0);
  const { tools } = await client.listTools();
  const names = tools.map(({ name }) => name);
  assert.ok(names.includes("create_model") && names.includes("refine_model"), names.join());
  assert.doesNotMatch((await run("tools")).out + names.join(), /blender_/);
});
