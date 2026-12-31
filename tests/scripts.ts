/** Small scripts for Flesh, which each build in a moment. */

/** One part, `Body`, that stands on the ground. `size` is its width; `more` goes before it. */
export const box = (size = 0.5, more = "") =>
  `import { box } from "flesh";\n${more}export default { Body: box(${size}, 0.5, 0.5).stand() };\n`;

/** A post that stands a little way into its slab: parts that cross, which a review shows up close. */
export const crossing = `import { box } from "flesh";
export default { Slab: box(1, 0.1, 1), Post: box(0.2, 1, 0.2).stand() };
`;

/** Fails with "There is no wood on its own". */
export const broken = box(0.5, "wood;\n");

/** Never ends. */
export const endless = box(0.5, "while (true);\n");

/** Changes a finished GLB: it stands to one side. */
export const moved = `import model from "model";
import { moving } from "flesh";
export default moving(model, {});
`;
