import { parseGlb } from "../../src/shared/glb.ts";

/** Whether Flesh wrote this GLB: then Blender never takes over what Flesh can't do with it. */
export const madeByFlesh = (model: Uint8Array): boolean =>
  (parseGlb(model).document as { asset?: { generator?: string } }).asset?.generator === "flesh";

/** Words that only a script for Blender, or a skill about one, has a use for. */
const blenderWords = /\bbpy\b|catkit_[a-z]|\bBlender\b|\b[Pp]ython\b|wireframe/;

/**
 * The parts of a text that hold for any engine: its paragraphs, list items and tables, less those
 * that speak of Blender. A section with nothing left goes too.
 */
export function withoutBlender(markdown: string): string {
  // Code is one block, whatever it holds.
  const all = markdown
    .split(/(^```[^]*?^```$)/m)
    .flatMap((part) => (part.startsWith("```") ? [part] : part.split(/\n{2,}|\n(?=(?:- |\d+\. ))/)))
    .map((block) => block.replace(/^\n+|\s+$/g, ""))
    .filter(Boolean);
  const holds = (block = "") => !blenderWords.test(block);
  // What only leads up to code goes with it.
  const blocks = all.filter(
    (block, at) => holds(block) && !(block.endsWith(":") && !holds(all[at + 1])),
  );
  return blocks
    .filter((block, at) => !block.startsWith("#") || !(blocks[at + 1] ?? "#").startsWith("#"))
    .reduce((text, block, at, kept) => {
      const item = /^(?:- |\d+\. )/;
      const together = item.test(block) && item.test(kept[at - 1] ?? "");
      return `${text}${at ? (together ? "\n" : "\n\n") : ""}${block}`;
    }, "");
}

/** What the checks advise in Blender's words, and what a script for Flesh does instead. */
const advice: [blender: string | RegExp, flesh: string][] = [
  [/, as catkit_cutout_material does/g, ", as `.card()` does"],
  [
    "Paint the texture with catkit_paint_image(..., background=None).",
    "Make it from a shape with `.card()`, which is clear around it.",
  ],
  ["Build it with catkit_add_humanoid.", "Make its bones with `person(…)`."],
  [
    "Build the skeleton with catkit_add_humanoid rather than by hand.",
    "Make its bones with `person(…)` rather than by hand.",
  ],
  [/with catkit_voxels at (\S+ \S+) \(voxelize meshes into the grid\)/g, "from boxes of $1"],
  [/with catkit_voxels at (\S+ \S+) and/g, "from boxes of $1 and"],
];

/** An error or a note of the checks, for the script of a model that Flesh made. */
export const adviceForFlesh = (text: string): string =>
  advice.reduce((said, [blender, flesh]) => said.replaceAll(blender, flesh), text);
