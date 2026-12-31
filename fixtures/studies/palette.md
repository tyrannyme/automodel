# Palettes and profiles

The sheet shows Kenney's actual Fantasy Town texture: one narrow strip per colour, each a
ramp from shadow to highlight. A model whose parts take their colours from a few such
strips reads as one set, and one small picture serves the whole kit.

## Use a saved project palette

Call `project_palette` to list or save palettes, and pass the `paletteId` to create or
refine; a pack with a single palette uses that one. In the script, `palette` holds its
colours by name, and `palette["Oak shadow"]` and `palette["Oak highlight"]` where the
palette has them. Saving a palette never rewrites saved versions.

```ts
import { lathe } from "flesh";
import { palette } from "pack";

// Oak from its shadow at the foot over its base to its highlight at the rim.
const ramp = [palette["Oak shadow"], palette.Oak, palette["Oak highlight"]];
const profile: [number, number][] = [
  [0, 0],
  [0.35, 0],
  [0.43, 0.5],
  [0.35, 1],
  [0, 1],
];
export default { Barrel: lathe(profile, 10, ramp) };
```

`.color(palette.Oak)` gives a part one flat colour. `lathe` and `loft` take a list: as many
colours as you like, spread from the first ring to the last, or one for each step between
rings, which makes clean bands. `.paint(([x, y, z]) => …)` colours by place, so parts that
meet at one height get the same colour there: paint the joined shape, not each plank by itself,
or a run of boards shows a sawtooth from dark to light.

Colour is not light. Leave shadows and highlights of the lighting to the game, and say what a
part is made of (`.wood()`, `.metal()`), so that iron answers light otherwise than oak.
To recolour a whole asset, change the palette and run its script again. Keep the names of
parts and colours in the script, so a later edit can find them.

## Place points where the profile changes

A `lathe` takes `[radius, height]` pairs from the bottom up. Three rings with ten sides
make a closed barrel of 60 triangles. The count says nothing about whether its proportions fit
a barrel, vase, tree or column; choose the profile for the subject.

Use fewer sides for small distant silhouettes and more for prominent close curves. Do not
smooth away a purposeful facet pattern or add dozens of rings where a straight plane already
describes the form. An open vessel needs real inner walls and a lip: come back down inside
with the profile.

Look at the saved model before you trust it: that a colour is there does not show that it, or
the direction of its ramp, looks good.
