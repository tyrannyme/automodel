---
name: polyhaven
description: "Free CC0 scans from Poly Haven: photographed textures, sky maps and realistic models. Read it when the brief asks for realistic or photographic surfaces, or a real sky."
---

# Poly Haven

Photographs of real surfaces, skies and things, free, with no key. They suit realistic work and clash with flat palettes,
voxels, PS1 and painted low poly: use them there only when the user asks. For stylized work Flesh's `.wood()`, `.stone()` and the rest
keep the pack's colours.

Search first and look at the previews, not the names. Then download one, not five to compare.

## A texture

1. `polyhaven_search { type: "textures", query: "wood planks" }`: each result has `sizeMeters`, the real size of one repeat.
2. `polyhaven_download { type: "textures", id: "wood_planks" }` saves `diffuse`, `normal` and `arm` in `folder`, and `maps` has their file names. Keep `1k`.
3. `reference_add` with those three files, then their three names as `references` of the build, in this order:

```ts
import { box, material, type Shape } from "flesh";
import { references } from "pack";

const [color, normal, arm] = Object.values(references); // in the order you gave them
const planks = material("Planks", "#ffffff", {
  rough: 1, // times what the map says
  metal: 1,
  image: { name: "planks", png: color.png },
  bumps: { name: "planks_normal", png: normal.png },
  finish: { name: "planks_arm", png: arm.png },
});
const REPEAT = 1.5; // the scan's sizeMeters

/** Lays the picture on from the side each face looks to, at its real size. */
const mapped = (shape: Shape) =>
  shape.of(planks).uv(([x, y, z], { normal: [a, b, c] }) => {
    const [u, v] = Math.abs(b) > 0.7 ? [x, -z] : Math.abs(a) > Math.abs(c) ? [z, y] : [x, y];
    return [u / REPEAT, v / REPEAT];
  });
export default { box: mapped(box(1, 0.8, 0.6).round(0.01).stand()) };
```

- No `finish()` around it: that paints a picture of its own over the scan.
- The real size is right up close. On ground or a cliff seen from afar, repeat every 2 to 4 times as much, and use two scans,
  or the grid shows. On a small stone, less, but not under a fifth.
- One set at 1k adds 2 to 4 MB to the GLB. One to three sets for a model, shared; plain `material`s for handles and trim.
- The version records the asset, its page and its authors, and a release names them.

## A model

`polyhaven_import` with the pack, a model or a `name`, and the id brings a scan in as a new version and records its source. Good for a
background prop in a realistic scene. `polycount` in the results says how heavy it is. Then treat it as any import: size, pivot, triangles,
as in `guide { topic: "planning" }`.

## A sky

`polyhaven_download { type: "hdris", id }` returns a `path`. `sky_add { file: path, name: "Clear morning" }` puts a copy in the pack, and
`scene_arrange { look: { sky: { id: "Clear morning" } } }` lights a scene with it.
1k or 2k is enough for light. When it beats a painted sky is in the skill `scenes`.

Say where it came from when you show it: "surface from Poly Haven, CC0, by Amal Kumar".
