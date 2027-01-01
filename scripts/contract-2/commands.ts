/** What isn't an operation: the command's own words, and what an MCP client is told. */
import { bool, list, named, object, text, type Schema } from "./shapes.ts";

const command = (
  path: string,
  positional: string[],
  summary: string,
  input: Record<string, Schema> = {},
  description = `${summary}.`,
) => ({ path, positional, summary, description, input: object(input) });

const guideInput = {
  "topic?": text(
    "start for the working rules, list for all topics, or one of those, such as flesh or characters.",
  ),
  "file?": text("A file that topic links to, by its path in that folder."),
};
const guide =
  "Read how to work with Automodel. Call it first, without a topic: one screen with the shortest way to a model and its picture. Then topic start has the working rules, and list all pages and skills.";

export const commands = [
  command("tools", ["words"], "Search the commands, skills and guide pages", {
    "words?": list(text()),
  }),
  command("mcp", [], "Serve an MCP client over stdin and stdout", {
    "allTools?": bool("List every tool, instead of the main ones and a search."),
  }),
  command(
    "setup",
    ["client"],
    "Print the entry that adds Automodel to an MCP client: claude, codex or cursor",
    { client: text(), "write?": bool("Save it in this folder's settings for claude or cursor.") },
  ),
  command("status", [], "Show the engine and its jobs"),
  command("stop", [], "Stop the engine, once it has no work", {
    "force?": bool("Stop it now. Running jobs end unsaved."),
  }),
  command("engine", [], "Run the engine here until it is stopped, instead of in the background"),
  command("library convert", ["folder"], "Convert a library of format 1, which stays as it is", {
    folder: text("The folder with packs/ in it."),
    "to?": text("The new library, a folder that is empty or not there. Else the library in use."),
    "plan?": bool("Only say how many packs there are, their size and the room there is."),
    "progress?": bool("Write a line of JSON to stderr before each pack and at the end."),
  }),
  command("version", [], "Print Automodel's version, or with --json also where it is"),
  command(
    "guide",
    ["topic", "file"],
    "Read how to work with Automodel: start here",
    guideInput,
    guide,
  ),
  command(
    "doctor",
    [],
    "Check that Automodel has what it needs: something to draw with, and Godot if you use it",
    {},
    "Check what Automodel needs on this machine: something to draw scenes and clips with, and Godot for the release check in it. Says how to get what is missing.",
  ),
  command(
    "open",
    ["pack"],
    "Open the Automodel app on a pack",
    { "pack?": named("The pack to show.") },
    "Bring up the Automodel app on a pack, starting it if it isn't open.",
  ),
];

const readOnly = { readOnlyHint: true, openWorldHint: false };

export const mcp = {
  protocols: ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05", "2024-10-07"],
  instructions:
    "Automodel makes 3D models and asset packs: build models with TypeScript scripts or import existing GLB files, refine them, look at the renders, arrange scenes, review, and release. Call guide first. find_tools has the tools that aren't listed.",
  /** The list, in its order: what an agent needs first comes first. */
  listed: [
    "guide",
    "pack_list",
    "pack_create",
    "pack_edit",
    "pack_show",
    "model_list",
    "model_show",
    "model_plan",
    "model_build",
    "model_refine",
    "model_inspect",
    "module_save",
    "scene_show",
    "scene_arrange",
    "scene_camera",
    "scene_capture",
    "model_import",
    "model_export",
    "reference_add",
    "remark_list",
    "review_start",
    "review_submit",
    "pack_check",
    "pack_release",
    "job_wait",
    "find_tools",
    "call_tool",
  ],
  own: [
    { name: "guide", description: guide, inputSchema: object(guideInput), annotations: readOnly },
    {
      name: "find_tools",
      description:
        "Search Automodel's other tools (palettes, textures, animation, effects, skies, backups, claims, jobs) and the guide. Exact names, several at once, give those tools' input.",
      inputSchema: object({ query: text('Words, or tools\' names: "model_edit review_view".') }),
      annotations: readOnly,
    },
    {
      name: "call_tool",
      description: "Run an Automodel tool that find_tools described.",
      inputSchema: object({
        name: text(),
        input: { type: "object", description: "Its input, as find_tools gives it." },
      }),
    },
  ],
};
