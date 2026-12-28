import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { shell } from "../../tests/shell.ts";

test("an agent gets the guide and the tools of the engine that makes new models, and no other", async (t) => {
  const { library, run, relay } = shell(t);
  const flesh = path.join(library, "..", "flesh");
  fs.mkdirSync(path.join(flesh, "docs"), { recursive: true });
  fs.writeFileSync(
    path.join(flesh, "docs", "guide.md"),
    "# Making models\n\n`box(width, height, depth)`, and `flesh guide gnome` prints one.",
  );
  fs.mkdirSync(path.join(flesh, "examples"));
  fs.writeFileSync(path.join(flesh, "examples", "gnome.ts"), "export default { gnome }\n");
  const choose = (engine: string) =>
    fs.writeFileSync(
      path.join(library, "..", "settings.json"),
      JSON.stringify({ models: { engine }, flesh: { folder: flesh } }),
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
  assert.match((await run("guide", "flesh")).out, /market_parts[^]*`box\(width, height, depth\)`/);
  assert.match((await run("guide", "flesh")).out, /`catkit guide gnome` prints one/);
  assert.match((await run("guide", "gnome")).out, /export default \{ gnome \}/);
  fs.rmSync(path.join(flesh, "docs"), { recursive: true });
  assert.match((await run("guide", "flesh")).out, /its guide isn't in/);
  choose("blender");
  const forBlender = await said();
  assert.match(forBlender, /Blender Python/);
  assert.doesNotMatch(forBlender, /Flesh|TypeScript/);
});
