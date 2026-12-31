import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { parse } from "yaml";

const skills = new URL("../guide/skills/", import.meta.url);

// Agents that load skills themselves refuse one whose frontmatter is invalid YAML, such as an
// unquoted description containing ": ".
test("every skill's frontmatter is valid YAML with a name and a description", () => {
  const names = fs
    .readdirSync(skills)
    .filter((name) => fs.existsSync(new URL(`${name}/SKILL.md`, skills)));
  assert.ok(names.length > 0);
  for (const name of names) {
    const file = new URL(`${name}/SKILL.md`, skills);
    const header = /^---\n([\s\S]*?)\n---/.exec(fs.readFileSync(file, "utf8"))?.[1];
    assert.ok(header, `${name}: no frontmatter`);
    const meta = parse(header) as { name?: unknown; description?: unknown };
    assert.equal(meta.name, name, `${name}: name`);
    assert.equal(typeof meta.description, "string", `${name}: description`);
  }
});
