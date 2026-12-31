import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { z } from "zod";
import { chatForEngine, guidanceForFlesh, inPassing } from "../src/engine/lib/flesh-chat.ts";
import { adviceForFlesh, withoutBlender } from "../src/engine/lib/flesh-words.ts";
import { guidanceByModel } from "../src/engine/lib/instruction-guidance.ts";
import fleshSkills from "../guide/skills/flesh.ts";
import type { ToolPart } from "../src/renderer/chat-activity.ts";
import { toolLabel } from "../src/renderer/chat-activity.ts";
import type { Pack } from "../src/shared/pack.ts";
import { resolveDynamic } from "./eve-events.ts";

/** What only a script for Blender says. */
const python = /\bbpy\b|catkit_[a-z]|Blender (?:Python|code)|Python in Blender/;

const guide = "# Making models\n\n`box(width, height, depth)`";

/** The settings of a library of its own, which name this engine for new models. */
function choose(t: TestContext, engine?: string): void {
  const library = fs.mkdtempSync(path.join(os.tmpdir(), "catkit-flesh-chat-"));
  const before = process.env.CATKIT_USER_DATA;
  process.env.CATKIT_USER_DATA = library;
  t.after(() => {
    if (before === undefined) delete process.env.CATKIT_USER_DATA;
    else process.env.CATKIT_USER_DATA = before;
    fs.rmSync(library, { recursive: true, force: true });
  });
  const flesh = path.join(library, "flesh");
  fs.mkdirSync(path.join(flesh, "docs"), { recursive: true });
  fs.writeFileSync(path.join(flesh, "docs", "guide.md"), guide);
  if (engine)
    fs.writeFileSync(
      path.join(library, "settings.json"),
      JSON.stringify({ models: { engine }, flesh: { folder: flesh } }),
    );
}

const frontmatter = (name: string) =>
  /^description:\s*(.+)$/m.exec(fs.readFileSync(`guide/skills/${name}/SKILL.md`, "utf8"))![1]!;

const folders = fs
  .readdirSync("guide/skills", { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => name);

/** What Eve sends: the instructions with the list of skills, and every tool. */
async function request() {
  const names = fs
    .readdirSync("src/engine/tools")
    .filter((name) => /(?<!\.test)\.ts$/.test(name))
    .map((name) => name.slice(0, -3));
  const tools = await Promise.all(
    names.map(async (name) => {
      const { default: tool } = await import(`../src/engine/tools/${name}.ts`);
      return tool.inputSchema instanceof z.ZodType
        ? [
            {
              type: "function" as const,
              name,
              description: tool.description as string,
              inputSchema: z.toJSONSchema(tool.inputSchema, { io: "input" }) as object,
            },
          ]
        : [];
    }),
  );
  const list = folders.map((name) => `- ${name}: ${frontmatter(name)}`).join("\n");
  const found = Object.entries(inPassing).map(([tool, swaps]) => ({
    tool,
    description: swaps.map(([blender]) => blender).join(" "),
  }));
  return {
    prompt: [
      {
        role: "system" as const,
        content: `${fs.readFileSync("agent/instructions.md", "utf8")}\n\n${list}`,
      },
      {
        role: "tool" as const,
        content: [
          {
            type: "tool-result" as const,
            toolCallId: "1",
            toolName: "eve__search",
            output: { type: "json" as const, value: { results: found } },
          },
        ],
      },
    ],
    tools: tools.flat(),
  };
}

type Asked = Awaited<ReturnType<typeof request>>;
const sent = (params: Asked) =>
  chatForEngine.transformParams!({ params, type: "stream", model: {} } as never) as Promise<Asked>;
const skills = () => resolveDynamic<Record<string, { content: string }> | null>(fleshSkills);

for (const engine of [undefined, "blender"])
  test(`with ${engine ?? "no setting"}, the chat is sent what it was, untouched`, async (t) => {
    choose(t, engine);
    const params = await request();
    const before = JSON.stringify(params);
    assert.equal(await sent(params), params);
    assert.equal(JSON.stringify(params), before);
    assert.equal(skills(), null);
  });

test("with Flesh, instructions and tools ask for TypeScript, and nothing for a new model names bpy", async (t) => {
  choose(t, "flesh");
  const params = await request();
  assert.match(JSON.stringify(params), python);
  const { prompt, tools } = await sent(params);
  const system = prompt[0]!.content as string;
  assert.match(system, /New models are made with Flesh, a modelling engine that runs TypeScript/);
  assert.doesNotMatch(system, python);
  assert.doesNotMatch(JSON.stringify(prompt[1]), python);
  assert.match(system, /^- asset-review: /m);
  assert.doesNotMatch(system, /^- (?:jointed-animation|stylized-low-poly): /m);
  assert.deepEqual(
    tools.map(({ name }) => name),
    params.tools.map(({ name }) => name),
  );
  for (const tool of tools) assert.doesNotMatch(JSON.stringify(tool), python, tool.name);
  const create = tools.find(({ name }) => name === "blender_create_model")!;
  assert.match(create.description, /TypeScript script, which Flesh runs/);
  for (const text of Object.values(guidanceByModel))
    assert.doesNotMatch(guidanceForFlesh(text), python);
});

test("Flesh's guide comes from its folder, and only the skill about Blender speaks Python", (t) => {
  choose(t, "flesh");
  const { flesh, blender, ...others } = skills()!;
  const chat = new Set(fs.readdirSync("src/engine/tools").map((name) => name.replace(/\.ts$/, "")));
  const outside = fs
    .readdirSync("src/engine/operations")
    .flatMap((file) => [
      ...fs
        .readFileSync(`src/engine/operations/${file}`, "utf8")
        .matchAll(/^ +name: "([a-z_]+)"/gm),
    ])
    .map(([, name]) => name!)
    .filter((name) => name.includes("_") && !chat.has(name));
  assert.ok(outside.includes("build_models"));
  assert.ok(flesh!.content.endsWith(guide));
  assert.match(flesh!.content, /view: "wireframe"/);
  assert.match(withoutBlender("Use wireframe to see the triangles."), /wireframe/);
  for (const [name, { content }] of Object.entries({ flesh: flesh!, ...others })) {
    assert.doesNotMatch(content, python, name);
    // Nor does it name a tool of the command line that a chat lacks.
    for (const tool of outside) assert.ok(!content.includes(`\`${tool}`), `${name}: ${tool}`);
    // It sends nobody to a skill that isn't listed.
    for (const [, named] of content.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g))
      if (folders.includes(named!))
        assert.match(named!, /^(?:asset|character|platformer|reference|scene|stage)-/, name);
  }
  assert.match(blender!.content, /runs Python in a temporary job scene/);
  assert.match(blender!.content, /^- jointed-animation: /m);
});

test("every phrase that is swapped for Flesh is still in its tool", async () => {
  const { tools } = await request();
  const said = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
  const texts = (tool: object): string[] =>
    Object.values(tool).flatMap((value) =>
      typeof value === "string" ? [value] : value && typeof value === "object" ? texts(value) : [],
    );
  for (const [name, swaps] of Object.entries(inPassing))
    for (const [blender] of swaps)
      assert.ok(
        texts(said[name] ?? {}).some((text) => text.includes(blender)),
        `${name}: ${blender}`,
      );
});

test("a text without Blender keeps its other paragraphs and drops the headings left empty", () => {
  assert.equal(
    withoutBlender(
      "# Style\n\nRound it.\n\n## Code\n\nWrite:\n\n```\nbpy.ops\n```\n\n## Look\n\n- Far away.\n- In Blender.",
    ),
    "# Style\n\nRound it.\n\n## Look\n\n- Far away.",
  );
  assert.equal(
    adviceForFlesh("No bones. Build it with catkit_add_humanoid."),
    "No bones. Make its bones with `person(…)`.",
  );
});

test("a tool's label names Blender only for a model that is made with it", () => {
  const model = (id: string, source: string) => ({
    id,
    name: "Cart",
    revisions: [{ id: "r", source }],
    selectedRevisionId: "r",
  });
  const pack = { models: [model("ts", "flesh"), model("py", "blender")] } as unknown as Pack;
  const label = (modelId: string | undefined, engine?: "blender" | "flesh") =>
    toolLabel({ name: "blender_query_model", state: "working", modelId } as ToolPart, pack, engine);
  assert.equal(label("py", "flesh"), "Reading model in Blender");
  assert.equal(label("ts"), "Reading model");
  assert.equal(label(undefined, "flesh"), "Reading model");
  assert.equal(label(undefined), "Reading model in Blender");
});

test("with Flesh gone from its folder, the chat says what to run", (t) => {
  choose(t, "flesh");
  fs.rmSync(path.join(process.env.CATKIT_USER_DATA!, "flesh"), { recursive: true });
  assert.throws(
    () => resolveDynamic(fleshSkills),
    /there is none in .+flesh\. Run `catkit settings set flesh\.folder FOLDER`/,
  );
});
