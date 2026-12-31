import assert from "node:assert/strict";
import { test } from "node:test";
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
