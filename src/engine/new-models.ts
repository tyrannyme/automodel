import fs from "node:fs";
import path from "node:path";
import { userDataFolder } from "./library.ts";
import type { JsonSchema, OperationInfo } from "./protocol.ts";
import { CatkitError } from "../shared/errors.ts";
import type { Engine } from "../shared/script-language.ts";

/**
 * What the settings say new models are made with. An agent gets the words for that one engine:
 * its guide, and tools that ask for its language. The command and the chat read this without the
 * engine, which is the one to say when the file is damaged.
 */
export function newModels(userData = userDataFolder()): { engine: Engine; folder?: string } {
  try {
    const { models, flesh } = JSON.parse(
      fs.readFileSync(path.join(userData, "settings.json"), "utf8"),
    ) as { models?: { engine?: string }; flesh?: { folder?: string } };
    if (models?.engine === "flesh" && flesh?.folder)
      return { engine: "flesh", folder: flesh.folder };
  } catch {
    // No settings yet: the defaults.
  }
  return { engine: "blender" };
}

/** Flesh's own guide, from its folder: CatKit has no copy. */
export function fleshGuide(folder: string): string {
  try {
    const text = fs.readFileSync(path.join(folder, "docs", "guide.md"), "utf8");
    // Its command prints more pages, which are topics here.
    return text.replaceAll(/`flesh guide ([\w-]+)`/g, '`guide { topic: "$1" }`');
  } catch {
    throw new CatkitError(
      "missing",
      `New models are made with Flesh, and its guide isn't in ${folder}.`,
      "Have the user set flesh.folder to a folder that has Flesh in it, or models.engine to blender.",
    );
  }
}

/** One of its other pages, `moving`, or a whole script to learn from, such as `gardener`. */
export function fleshPage(folder: string, name: string): string | undefined {
  if (!/^[\w-]+$/.test(name)) return undefined;
  const file = [
    path.join(folder, "examples", `${name}.ts`),
    path.join(folder, "docs", `${name}.md`),
  ].find((at) => fs.existsSync(at));
  if (!file) return undefined;
  return name === "moving" || file.endsWith(".ts") ? fs.readFileSync(file, "utf8") : undefined;
}

/** Who is told: an agent on the command line or MCP, or the app's chat, which goes by IDs and has skills. */
export type Audience = "outside" | "chat";

interface Words {
  summary: string;
  description: string;
  fields?: Record<string, string>;
}

/** What the tools that take a script say where it is one for Flesh. */
function wording(audience: Audience): Record<string, Words> {
  const chat = audience === "chat";
  const timeoutSeconds = "Limit for the script, up to 600 (default 180).";
  const code = `TypeScript${chat ? "" : ", or @file with the path of a script"}. It imports its words from "flesh" and ends with export default { part, … }. Y up, metres, standing on y = 0, front facing +Z. ${chat ? "The `flesh` skill" : "The guide's `flesh` page"} has every word.`;
  const by = chat ? "by ID" : "by name";
  const palette = (otherwise: string) =>
    `The palette for \`import { palette } from "pack"\`, ${by}; ${otherwise} if left out.`;
  const referenceIds = 'Reference images for `import { references } from "pack"`, PNG or JPEG.';
  const again = chat
    ? "rerun with blender_refine_model edits: []"
    : "rebuild with build_models { module }";
  return {
    blender_create_model: {
      summary: "Build a planned model's first version with a TypeScript script",
      description:
        "Build a planned model's first version from a TypeScript script, which Flesh runs. Saves the script and GLB, and returns geometry, automatic checks and a preview. If it fails nothing is saved: correct the code and call again. To change a model that has a version, use blender_refine_model.",
      fields: {
        timeoutSeconds,
        code,
        paletteId: palette("the pack's only one"),
        referenceIds,
      },
    },
    blender_refine_model: {
      summary: "Change a model with edits to its script",
      description: `Save a new version of a model. Send one of: edits, exact replacements in the selected version's script ([] reruns it on changed modules), or code with rebuild: true, a whole new script in the language the model was made in. A finished file without a script, such as an import, takes code alone: import model from "model", import { moving } from "flesh", and export default moving(model, { parts }) with only the parts that change: the rest stays, clips, bones and sockets too. Fails with \`conflict\` if someone else changed the model since.`,
      fields: {
        timeoutSeconds,
        code: `With rebuild: true, or without it for a finished file. ${code}`,
        rebuild:
          "With code: it is the model's whole new script. Left out, code changes a finished file that has no script.",
        paletteId: palette("the one it was built with"),
        referenceIds,
      },
    },
    blender_query_model: {
      summary: "Run a TypeScript script on a saved model and read what it prints, saving nothing",
      description:
        'Ask about a saved model with TypeScript that prints: import model, { parts, clips, bones, sockets } from "model"; console.log(parts, model.lid.bounds). model has the shape of every part by name. Returns what console.log said, and saves nothing.',
      fields: {
        timeoutSeconds,
        code: "TypeScript that prints with console.log. Y is up, as in a script that builds.",
      },
    },
    blender_inspect_model: {
      summary: "Draw a model from one view, or as a review or close-up sheet",
      description: `Draw a model's selected GLB. review is a sheet of five views; contacts are close-ups of the places the checks named, and where parts cross or leave a slit; portrait is a character's head; world is the pack's world.${chat ? " expressions shows each expression at full weight. node draws one part by itself, and clip with seconds one moment of a clip." : ""} wireframe is only for models made with Blender.`,
    },
    pack_module: {
      summary: "Save, edit or remove code that several models' scripts import",
      description: `Save TypeScript that model scripts import by name: write what a set has in common once, as exported functions with parameters. Send one of code, edits or remove. Changing a module rebuilds nothing; the result lists the models to ${again}.`,
      fields: {
        timeoutSeconds,
        name: 'As imported: chess_pieces for `import { knight } from "chess_pieces"`.',
        code: `The module's whole source, starting with a one-line comment that says what it is for${chat ? "" : ", or @file with its path"}.`,
      },
    },
  };
}

/** Phrases in what tools and their fields say that hold for Blender's models only. */
const phrases: [blender: string, flesh: string][] = [
  [
    "rigged with catkit_add_humanoid on CatKit's",
    "whose bones are those of person(…) in its script, CatKit's",
  ],
  ["rigged with catkit_add_humanoid", "whose bones are those of person(…) in its script"],
  ["on Blender's axes", "on CatKit's axes, Z up and the front at -Y"],
];

const reworded = (text: string) =>
  phrases.reduce((said, [blender, flesh]) => said.replaceAll(blender, flesh), text);

/** A schema whose descriptions, however deep, are for Flesh. */
export function fleshSchema<T>(schema: T): T {
  if (Array.isArray(schema)) return schema.map(fleshSchema) as T;
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [
      key,
      key === "description" && typeof value === "string" ? reworded(value) : fleshSchema(value),
    ]),
  ) as T;
}

/** A tool's description and input for an agent whose new models are made with Flesh. */
export function forFlesh<
  T extends { name: string; description?: string | undefined; inputSchema: object },
>(tool: T, audience: Audience): T {
  const said = wording(audience)[tool.name];
  const inputSchema = fleshSchema(tool.inputSchema) as JsonSchema;
  if (!said) return { ...tool, inputSchema };
  const { fields = {}, summary, description } = said;
  const properties = Object.fromEntries(
    Object.entries(inputSchema.properties ?? {}).map(([name, schema]) => [
      name,
      fields[name] ? { ...schema, description: fields[name] } : schema,
    ]),
  );
  return {
    ...tool,
    ...("summary" in tool && { summary }),
    description,
    inputSchema: { ...inputSchema, properties },
  };
}

/** The operations as an agent sees them that makes new models with this engine. */
export const toolsFor = (engine: Engine, operations: OperationInfo[]): OperationInfo[] =>
  engine === "blender"
    ? operations
    : operations.map((operation) => ({
        ...forFlesh(operation, "outside"),
        ...(operation.name === "build_models" && {
          examples: {
            models: [
              {
                model: "Crate",
                code: 'import { crate } from "market_parts";\nexport default crate();',
                note: "First build",
              },
            ],
          },
        }),
      }));
