import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { shell } from "../../tests/shell.ts";

test("an agent gets the guide and the tools of the engine that makes new models, and no other", async (t) => {
  const { library, run, relay } = shell(t);
  fs.mkdirSync(path.join(library, ".."), { recursive: true });
  const choose = (engine: string) =>
    fs.writeFileSync(
      path.join(library, "..", "settings.json"),
      JSON.stringify({ models: { engine } }),
    );
  const said = async () => {
    const pages = await Promise.all(
      [["guide"], ["guide", "kits"], ["guide", "releases"], ["model", "build", "--help"]].map(
        async (words) => (await run(...words)).out,
      ),
    );
    const { client } = await relay();
    const { tools } = await client.listTools();
    return [...pages, client.getInstructions(), JSON.stringify(tools)].join("\n");
  };
  choose("flesh");
  const forFlesh = await said();
  assert.match(forFlesh, /TypeScript/);
  assert.doesNotMatch(forFlesh, /Blender Python|catkit_[a-z]+\(|\bbpy\b|guide helpers/);
  assert.match((await run("guide", "flesh")).out, /market_parts[^]*`box\(/);
  assert.match((await run("guide", "flesh")).out, /`catkit guide gardener`/);
  assert.match((await run("guide", "gardener")).out, /export default/);
  choose("blender");
  const forBlender = await said();
  assert.match(forBlender, /Blender Python/);
  assert.doesNotMatch(forBlender, /Flesh|TypeScript/);
});
