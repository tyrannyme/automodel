import fs from "node:fs";
import path from "node:path";
import type { LanguageModelMiddleware } from "ai";
import { fleshGuide, forFlesh, newModels } from "../../src/engine/new-models.ts";
import { withoutBlender } from "./flesh-words.ts";
import { userFolder } from "./provider-settings.ts";

type Params = Parameters<NonNullable<LanguageModelMiddleware["transformParams"]>>[0]["params"];
type ToolMessage = Extract<Params["prompt"][number], { role: "tool" }>;
type Output = Extract<ToolMessage["content"][number], { type: "tool-result" }>["output"];

/**
 * The chat, when the settings say that new models are made with Flesh. Its instructions, skills
 * and tools are written for Blender. This gives the model their counterparts for Flesh, on the
 * way to it: with Blender chosen, nothing here touches what is sent.
 */
export const chatEngine = () => newModels(userFolder());

const inInstall = (...names: string[]) =>
  fs.readFileSync(path.join(process.env.CATKIT_APP_ROOT ?? process.cwd(), ...names), "utf8");

/** A passage of the text for Blender, by how it starts and how it ends, and what stands there for Flesh. */
type Passage = [start: string, end: string, flesh: string];

/** The passage's place in the text. The text changing under it is an error, as nobody would see it otherwise. */
function placeOf(text: string, [start, end]: Passage): [from: number, to: number] {
  const from = text.indexOf(start);
  const last = from < 0 ? -1 : text.indexOf(end, from);
  if (last < 0)
    throw new Error(
      `agent/lib/flesh-chat.ts looks for a passage that is gone: ${JSON.stringify(start)}`,
    );
  return [from, last + end.length];
}

function amend(text: string, passages: Passage[]): string {
  return passages.reduce((said, passage) => {
    const [from, to] = placeOf(said, passage);
    return said.slice(0, from) + passage[2] + said.slice(to);
  }, text);
}

/** `agent/instructions.md`, where it speaks of Blender's scripts or of a skill that does. */
const instructionPassages: Passage[] = [
  [
    "Load the style skill the request calls for:",
    "a face, hair or an outfit.",
    "New models are made with Flesh, a modelling engine that runs TypeScript: load `flesh` before your first script. It is all a script can say, and what makes a model good. Load the style skill the request calls for: `flesh-polished-stylized` (smooth, rounded, console-quality work such as the look of a big-studio 3D platformer) or `flesh-stylized-low-poly` (faceted Kenney-like props), plus `flesh-polished-character` for a character with a face, hair or an outfit, `flesh-kits` for pieces that snap together, and `flesh-light` for phones, crowds and things a few centimetres long. Leaves, grass and ivy are in `flesh`. Where the request needs what `flesh` says isn't there, tell the user rather than faking it. A skill named somewhere that isn't in your list is for Blender: leave it. A model whose saved script is Python was made with Blender and stays with it: load `blender` before you change one. A finished file without a script, such as an import or a Tripo or Poly Haven result, is changed with `blender_refine_model` and TypeScript in `code`, as `flesh` says under Changing and asking. Only one that moves, with clips or a skeleton to keep, needs `blender`.",
  ],
  [
    "Blender creation/refinement runs Python",
    "export files alone.",
    "Make changes one call at a time.",
  ],
  [
    "Plain `code` runs on the selected revision's saved `.blend`",
    "without an editable script.",
    "The script is the model: there is no scene to run more code on.",
  ],
  [
    "Follow glTF's facing convention:",
    "declare as `acceptance.pivot`.",
    "In a script Y is up, the front faces +Z and the model stands on y = 0, centred, unless the brief needs another pivot such as a hinge or wall mount, which you declare as `acceptance.pivot`. CatKit measures with Z up and the front at −Y: `[x, y, z]` in the script is `[x, -z, y]` in `bounds`, `checks` and `acceptance`.",
  ],
  [
    "When a model needs animation clips such as walk, hit or die,",
    "bending the surface under the paint.",
    "When a model needs animation clips such as walk, hit or die, read \"Moving\" in `flesh` before building it, since the model must be built for its motion. A humanoid character stands on the bones of `person`, which are CatKit's standard skeleton, and shares the pack's clips through a pack module. Load `character-animation` before keying clips, and `platformer-moveset` for a platformer's player character. When a character or creature must blink, talk or emote, load `flesh-facial-expressions` for the names its morphs need.",
  ],
  ["unlike Blender's Z-up", ".", "unlike the Z-up of CatKit's reports."],
  ["A Blender render does", "loaded.", "A model's preview does not prove the playground loaded."],
  ["an API such as Blender Python, glTF", "three.js", "an API such as glTF or three.js"],
  [
    "Load `tripo-3d` or `polyhaven`",
    "using them",
    "Load `flesh-tripo-3d` or `flesh-polyhaven` before using them",
  ],
  [
    "then inspect the returned original files in Blender",
    "materials.",
    "and learn from their descriptions and measurements.",
  ],
];

/** What the calls that name a conversation and predict a message say of CatKit. */
export const aboutCatkit = (text: string): string =>
  chatEngine().engine === "flesh"
    ? text.replace(" 3D game assets in Blender", " 3D game assets")
    : text;

/** The chat model's own guidance, for the one that names skills and helpers. */
const guidancePassages: Passage[] = [
  [
    "Load the skills relevant to the work with eve__skill.",
    "construction guidance for a building.",
    "Load the skills relevant to the work with eve__skill. flesh is every word a script can use and what makes a model good: load it before your first script. asset-direction handles consistency and briefs; reference-to-model interprets images; flesh-stylized-low-poly guides cohesive palette props; flesh-polished-stylized guides smooth, rounded console-quality assets; flesh-polished-character adds faces, hair and outfits; flesh-kits is for pieces that snap together and flesh-light for phones, crowds and small things; character-animation gives every clip its timing, weight and planted feet, and platformer-moveset a platformer hero's set of moves; flesh-facial-expressions names the expressions of faces that blink, talk and emote; flesh-tripo-3d and flesh-polyhaven say when generated and scanned models fit; asset-review guides exported-artifact review. Use stage-demo-scene for composition and scene-environment for terrain, water, atmosphere and effects.",
  ],
  ["For a single small prop, also read", "boards, wheels and posts. ", ""],
  ["Color any new or rebuilt mesh with", "UVs, and count", "Count"],
];

export const guidanceForFlesh = (text: string): string =>
  text.includes(guidancePassages[0]![0]) ? amend(text, guidancePassages) : text;

/** Skills that say how to work and not what to write: the chat's list keeps them. */
const anyEngine = [
  "asset-direction",
  "asset-review",
  "character-animation",
  "platformer-moveset",
  "reference-to-model",
  "scene-environment",
  "stage-demo-scene",
];

/**
 * The sections of other skills that hold for any engine: how a style looks, and what services do.
 * `reads` changes words that hold for Blender only, before what else speaks of it is left out.
 */
const sections: Record<string, { about: string; keeps: string[]; reads?: Passage[] }> = {
  "stylized-low-poly": {
    about:
      "What makes a faceted, Kenney-like low-poly prop or character good: silhouette, where triangles go, judging it. For smooth, rounded work use flesh-polished-stylized.",
    keeps: ["Make the important shape work", "Judge the exported result"],
    reads: [[", and with `view", "matters.", "."]],
  },
  "polished-stylized": {
    about:
      "What makes console-quality stylized work, as in big-studio 3D platformers: soft chunky forms, rounded edges, clean colours, appeal, budgets. Use when the request asks for smooth, soft, polished or toy-like work.",
    keeps: ["Design for appeal", "Shape", "Budget", "Check the result"],
  },
  "polished-character": {
    about:
      "Measure a character's reference sheet, and find what is wrong with its face, hair and outfit. Use with flesh-polished-stylized for a character with a face, hair or an outfit.",
    keeps: ["Read the sheet before building", "Check the result"],
  },
  "facial-expressions": {
    about:
      "The names for the expressions of a face that blinks, talks and emotes, which games look for, and how to check them. A script makes each as a morph.",
    keeps: ["Names", "Check it"],
    reads: [[" There are\ntwo tools", "`catkit_add_expression`.", ""]],
  },
  "tripo-3d": {
    about:
      "When to generate a model with Tripo (paid) rather than build it from a script, and which input and follow-up to choose. Use for an organic, complex or sculpted subject, realistic textured output, or when the request names Tripo.",
    keeps: [
      "Tripo or a script",
      "Choosing inputs",
      "Follow-ups with `process_3d_model`",
      "When waiting stops",
      "Provenance",
    ],
    reads: [
      [
        "if it is missing, say so and build in Blender",
        ".",
        "if it is missing, say so and build it from a script.",
      ],
      ["## Tripo or Blender", "\n", "## Tripo or a script\n"],
      ["Build in Blender instead", "when", "Write a script instead when"],
      ["(pack modules), is voxel, PS1 or painted", "low poly,", "(pack modules),"],
      [
        "later changes are Blender `code` on the saved scene",
        ",",
        "later changes are made in place, as the `blender` skill says,",
      ],
      ["but Blender code is free", ".", "but a change in place is free."],
      [
        "Key custom clips on Tripo's skeleton with",
        "animation`.",
        "Key custom clips on Tripo's skeleton as the `blender` skill says.",
      ],
      ["Prefer free Blender fixes", "for", "Prefer free changes in place for"],
    ],
  },
  polyhaven: {
    about:
      "Light a scene with one of Poly Haven's free HDRI skies, or import one of its realistic models. Its textures are for models made with Blender: a script for Flesh can't use them.",
    keeps: ["HDRI skies", "Tell the user where it came from"],
  },
};

const skillFile = (name: string) => inInstall("agent", "skills", name, "SKILL.md");
const skillBody = (text: string) => text.replace(/^---\n[^]*?\n---\n/, "");

/** The names in a text for Flesh: of the part of a skill it has, and of `flesh` for all others. */
const fleshNames = (text: string) =>
  text.replace(/`([a-z][a-z0-9]*(?:-[a-z0-9]+)+|foliage|polyhaven)`/g, (whole, name: string) =>
    sections[name]
      ? `\`flesh-${name}\``
      : !anyEngine.includes(name) && blenderSkills().some((skill) => skill.name === name)
        ? "`flesh`"
        : whole,
  );

function partFor(name: string): string {
  const { keeps, reads = [] } = sections[name]!;
  const [opening, ...rest] = amend(skillBody(skillFile(name)), reads).split(/^(?=## )/m);
  const kept = keeps.map((title) => {
    const found = rest.find((section) => section.startsWith(`## ${title}\n`));
    if (!found) throw new Error(`The skill ${name} has no section ${JSON.stringify(title)}.`);
    return found;
  });
  return fleshNames(withoutBlender([opening, ...kept].join("\n\n")));
}

/** The skills about Blender, which stay loadable by name but leave the list. */
function blenderSkills(): { name: string; description: string }[] {
  const folder = path.join(process.env.CATKIT_APP_ROOT ?? process.cwd(), "agent", "skills");
  return fs
    .readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !anyEngine.includes(entry.name))
    .map(({ name }) => ({
      name,
      description: (/^description:\s*(.+)$/m.exec(skillFile(name))?.[1] ?? "").replace(
        /^["']|["']$/g,
        "",
      ),
    }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

interface Tool {
  description: string;
  inputSchema: { shape: Record<string, { description?: string }> };
}

/** What the chat says of Blender when it makes everything with it, for a model that stays there. */
function blenderSkill(tools: Record<string, Tool>): string {
  const instructions = inInstall("agent", "instructions.md");
  const about = Object.entries(tools).map(([name, { description, inputSchema }]) =>
    [
      `### \`${name}\``,
      description,
      ...(inputSchema.shape.code?.description
        ? [`\`code\`: ${inputSchema.shape.code.description}`]
        : []),
    ].join("\n\n"),
  );
  return [
    "# Changing a model with Blender",
    "A model whose script is Python was made with Blender and keeps it. A finished file, such as an import or a Tripo or Poly Haven result, has no script. TypeScript changes one and keeps its clips, bones and sockets, as `flesh` says. Python in Blender is for what that can't do, such as a new skeleton. New models are made with Flesh and not with this. Where your instructions and tools speak of TypeScript, this stands instead for such a model.",
    "## The rules",
    ...instructionPassages.slice(1, 5).map((passage) => {
      const [from, to] = placeOf(instructions, passage);
      return instructions.slice(from, to);
    }),
    "## The tools",
    ...about,
    "## Skills for it",
    "`eve__skill` loads each by name.",
    blenderSkills()
      .map(({ name, description }) => `- ${name}: ${description}`)
      .join("\n"),
  ].join("\n\n");
}

/** Where the guide's pages name a tool that the command line and MCP have and the chat doesn't. */
const pagePassages: Record<string, Passage[]> = {
  flesh: [
    ["`blender_create_model` or", "`build_models` runs it", "`blender_create_model` runs it"],
    [
      "Changing a module rebuilds nothing:",
      "an older version.",
      "Changing a module rebuilds nothing: the result lists the models made with an older version, and `blender_refine_model { edits: [] }` rebuilds one.",
    ],
    ["`build_models { world: true }`", "stops it.", ""],
  ],
  kits: [["`build_models {", "}`.", "`blender_refine_model { edits: [] }`."]],
  light: [[" `read_textures`", "with `to`.", ""]],
};

/** The chat shows a failed turn's message to the user, and not what to do next, so it says both. */
function guideOf(folder: string): string {
  try {
    return fleshGuide(folder);
  } catch {
    throw new Error(
      `New models are made with Flesh, and there is none in ${folder}. Run \`catkit settings set flesh.folder FOLDER\` with the full path of the folder that holds flesh.wasm, or \`catkit settings set models.engine blender\` to go back to Blender.`,
    );
  }
}

/** The skills the chat gets with Flesh, or null with Blender. */
export function fleshSkills(tools: Record<string, Tool>) {
  const { engine, folder } = chatEngine();
  if (engine === "blender" || !folder) return null;
  const page = (name: string) =>
    amend(inInstall("guide", "flesh", `${name}.md`), pagePassages[name] ?? []).trim();
  const titled = (name: string) => page(name).split("\n", 1)[0]!.replace(/^#\s*/, "");
  return {
    flesh: {
      description: `${titled("flesh")}. Load it before your first script for a new model.`,
      content: `${page("flesh")}\n\n${guideOf(folder).trim()}`,
    },
    "flesh-kits": { description: titled("kits"), content: page("kits") },
    "flesh-light": { description: titled("light"), content: page("light") },
    ...Object.fromEntries(
      Object.entries(sections).map(([name, { about }]) => [
        `flesh-${name}`,
        { description: about, content: partFor(name) },
      ]),
    ),
    blender: {
      description:
        "Python in Blender, only for changing a model whose saved script is Python, or a finished file that needs what `flesh` can't do to it, such as a new skeleton. Never for a new model.",
      content: blenderSkill(tools),
    },
  };
}

/** What tools say in passing of Blender, by tool. Their own descriptions hold the rest. */
export const inPassing: Record<string, [blender: string, flesh: string][]> = {
  generate_reference_image: [["Views use Blender Z-up axes", "Views use CatKit's Z-up axes"]],
  generate_3d_model: [
    ["low-poly assets in Blender instead", "low-poly assets from a script instead"],
    ["with blender_refine_model code,", "in place (the `blender` skill says how),"],
    ["Inspect the saved GLB in Blender for", "Inspect the saved GLB for"],
  ],
  process_3d_model: [
    ["(such as a Blender model)", "(such as one made from a script)"],
    [
      "use blender_refine_model code for exact scale",
      "change it in place (the `blender` skill says how) for exact scale",
    ],
    ["Inspect the saved GLB in Blender for", "Inspect the saved GLB for"],
  ],
  polyhaven_search: [
    [
      "and use the texture in Blender code with catkit_polyhaven_material, or bring",
      "for a sky or for a texture of a model made with Blender (a script for Flesh can't use one), or bring",
    ],
  ],
  polyhaven_download: [
    [
      "ready for catkit_polyhaven_material(id) in Blender code (blender_create_model / blender_refine_model); the Blender job reads the cache, so download first.",
      "for models made with Blender only: a script for Flesh can't use one.",
    ],
  ],
  polyhaven_import_model: [
    [
      "or restyle with blender_refine_model code;",
      "or restyle in place (the `blender` skill says how);",
    ],
    ["Run the Blender checks", "Run the checks"],
  ],
  model_complexity: [["Read-only, no Blender required.", "Read-only."]],
  web_search: [["such as Blender Python, glTF", "such as glTF"]],
  read_asset_study: [
    [
      "palette: actual Kenney color map and CatKit's reusable Blender palette/profile helper API. CatKit props with their authored job code —",
      "palette: actual Kenney color map. CatKit props, in words —",
    ],
    [", and a one-line source edit", ""],
  ],
  search_reference_library: [
    [
      "original model paths for Blender inspection, descriptions,",
      "original model paths, descriptions,",
    ],
    [
      "Inspect geometry and materials before drawing construction conclusions.",
      "A script can't open the files.",
    ],
  ],
  project_palette: [["refining a Blender model", "refining a model"]],
  import_from_pack: [
    ["e.g. `import chess_pieces`", 'e.g. `import { knight } from "chess_pieces"`'],
    ["(GLB, script and Blender source)", "(GLB and script)"],
  ],
  pack_context: [
    [
      '(base "empty" rebuilds the model; base "parent" ran on the parent\'s scene)',
      "(TypeScript for a model made with Flesh, Python for one made with Blender)",
    ],
  ],
};

const said = (tool: string, text: string) =>
  (inPassing[tool] ?? []).reduce(
    (words, [blender, flesh]) => words.replaceAll(blender, flesh),
    text,
  );

type Schema = { description?: string; properties?: Record<string, Schema> };

/** A tool as the model is told of it. */
export function toolForFlesh<
  T extends { name: string; description?: string | undefined; inputSchema: object },
>(tool: T): T {
  const mine = forFlesh(tool, "chat");
  const { properties } = mine.inputSchema as Schema;
  return {
    ...mine,
    ...(mine.description && { description: said(tool.name, mine.description) }),
    ...(properties && {
      inputSchema: {
        ...mine.inputSchema,
        properties: Object.fromEntries(
          Object.entries(properties).map(([name, field]) => [
            name,
            field.description
              ? { ...field, description: said(tool.name, field.description) }
              : field,
          ]),
        ),
      },
    }),
  };
}

/** The system text: the instructions with their passages for Flesh, and no skill for Blender listed. */
export function systemForFlesh(text: string): string {
  const instructed = text.includes("# CatKit\n") ? amend(text, instructionPassages) : text;
  const gone = new Set(blenderSkills().map(({ name }) => name));
  return instructed
    .split("\n")
    .filter((line) => !gone.has(/^- ([a-z0-9-]+): /.exec(line)?.[1] ?? ""))
    .join("\n");
}

/** What `eve__search` found: the tools kept out of the list, described as the list would. */
function foundForFlesh(output: Output): Output {
  if (output.type !== "json") return output;
  const value = output.value as { results?: { tool?: string }[] } | null;
  if (!value || !Array.isArray(value.results)) return output;
  const results = value.results.map((entry) =>
    entry.tool
      ? Object.fromEntries(
          Object.entries(entry).map(([key, text]) => [
            key,
            typeof text === "string" ? said(entry.tool!, text) : text,
          ]),
        )
      : entry,
  );
  return { ...output, value: { ...value, results } };
}

/** Gives the building agent the words for the engine that the settings choose. */
export const chatForEngine: LanguageModelMiddleware = {
  transformParams: async ({ params }) => {
    if (chatEngine().engine === "blender") return params;
    return {
      ...params,
      prompt: params.prompt.map((message) =>
        message.role === "system"
          ? { ...message, content: systemForFlesh(message.content) }
          : message.role === "tool"
            ? {
                ...message,
                content: message.content.map((part) =>
                  part.type === "tool-result" && part.toolName === "eve__search"
                    ? { ...part, output: foundForFlesh(part.output) }
                    : part,
                ),
              }
            : message,
      ),
      ...(params.tools && {
        tools: params.tools.map((tool) => (tool.type === "function" ? toolForFlesh(tool) : tool)),
      }),
    };
  },
};
