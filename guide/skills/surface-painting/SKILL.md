---
name: surface-painting
description: Paint on a model by place, such as moss, dirt, chipped edges, stains, markings or a recolour, and map a texture of your own. Read it when a surface must tell more than its material.
---

# Surface painting

`.paint(f, 1024)` calls `f` for every pixel with its place on the model and what the surface is like there. You never plan a
layout, and paint crosses parts without a seam. Flesh's guide has the words, under "Painted pictures". This is what to do
with them.

- Stains, moss, wear and faces are paint, not thin boxes laid on: those flicker. Only what changes the outline is shape.
- `finish` already gives grime in corners, rubbed edges and dirt near the ground. Paint only the one or two places that
  tell what happened.
- Match the pack: hard, flat patches in a stylized one, soft fades only in a painterly or realistic one.

## Moss, and anything that settles

```ts
import { box, finish, join, noise } from "flesh";

const block = (wide: number, tall: number, deep: number) =>
  box(wide, tall, deep).round(0.03).stand();
const blocks = join(
  block(0.9, 0.35, 0.6),
  block(0.7, 0.3, 0.5).up(0.34).spin(6),
  block(0.5, 0.5, 0.35).up(0.63).spin(-5),
);
const statue = blocks
  .color("#a39b8b")
  .stone()
  .paint((p, here) => {
    const settle = Math.max(Math.min((here.normal[1] - 0.5) / 0.35, 1), here.hollow);
    const amount = settle * 0.65 + noise(p, 0.18, 7) * 0.6;
    if (amount < 0.8) return undefined; // less moss: raise it
    return { color: amount > 0.92 ? "#4f6334" : "#6b7f45", rough: 0.95, bump: 0.004 };
  }, 1024);
export default finish({ statue }, 0.2);
```

**Add** the noise to how much settles and cut once. Patches then grow out of ledges and seams. Multiplying the two scatters spots
everywhere, like camouflage. Start `normal[1]` at 0.5, or steep sides count as up. A second, darker step inside the first
gives the patch a damp heart. Dirt that rises from the floor is the same with `1 - y / 0.3` in it.

## Chipped paint

`here.edge * 0.7 + noise(p, 0.04, 3) * 0.6 > 0.72` is bare metal on the corners, broken up. Return its colour with
`rough` and `metal` too: bare tin shines where paint doesn't.

```ts
import { box, finish, noise } from "flesh";

const bin = box(0.5, 0.9, 0.5).round(0.012, 1).stand().color("#3f7f8c");
const chipped = bin.paint(
  (p, here) =>
    here.edge * 0.7 + noise(p, 0.04, 3) * 0.6 > 0.72
      ? { color: "#8b8f96", rough: 0.45, metal: 0.8 }
      : undefined,
  1024,
);
export default finish({ chipped }, 0.2);
```

## Markings

- A stripe or a mask is a hard switch on the place: `y > 0.3 ? "#e8762c" : undefined`. A belly is where the skin looks down,
  `here.normal[1] < -0.35`. Marked off with a box of places it gets straight edges.
- A picture that you draw from shapes and lay on as a cutout is `.card()`, then `.onto()`: see `expression` in the skill
  `characters` for a face.
- Letters are `text()`, a few millimetres raised, or cut in.

## An imported model

`import model from "model"`, and paint its part. `here.color` is what is there now, so
`mix(here.color, "#3f6f8c", 0.7)` recolours and keeps the painted folds and shade. To pick a region by its old colour, print a few
first with `model_query`, then compare `here.color` in the script. Paint after the shape is final.

## A texture of your own

Add it with `reference_add` and name it in `references` of the build. `material(name, "#ffffff", { image, bumps, finish })` takes a colour
picture, a normal map (OpenGL, green up) and a map with roughness in green and metal in blue, and `.uv` says how they lie. The skill `polyhaven`
has a whole script, with `uv` in real metres. A concept drawing is not a texture: its light and its angle are baked in.
Leave out `finish()`.

**Judge it** close and at the game's size: `model_inspect { model, node: "statue" }` for the paint, the thumbnail for whether it still reads
as one material. Sizes: 512 for a small prop, 1024 for most, 2048 for a figure seen close.
