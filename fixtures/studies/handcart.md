# Handcart: an assembly of plain parts with real gaps

A small prop built in Automodel from a brief asking for chunky wheels with dark
rims, a visible axle, a deep open bed with plank gaps, two shafts and restrained
iron corner fittings, within 900 triangles and one material: a model for
minimal props. Measured export: 640 triangles, 1,224
glTF position entries, one palette material. Bounds 2.00 × 2.58 × 1.14 m.

Every named feature is a separate simple part: gapped boxes for the floor, side
and end boards, a 12-sided disc and a 4-sided torus for each wheel and rim, an
8-sided hub and axle, two long boxes for the shafts. The gaps between boards are
real spaces, so they stay visible in the 48 px view; painting stripes on a solid
box would not. Wheels have thickness and a rim proud of the disc, so they read
from the side and from above. Color is flat per part, from the palette.

A script for a cart like it is short:

```ts
import { box, drum, join, ring } from "flesh";
import { palette } from "pack";

const [oak, iron] = [palette.Oak, palette.Iron];
const board = (wide: number, tall: number, deep: number) => box(wide, tall, deep).color(oak);
const three = [0, 0.15, 0.3];

// The gaps are real: boards of 0.205 every 0.23, held by three beams below.
const floor = join(
  ...[-2, -1, 0, 1, 2].map((k) => board(0.205, 0.12, 1.18).at(k * 0.23, 0.64, 0)),
  ...[-0.4, 0, 0.4].map((z) => board(1.14, 0.08, 0.1).at(0, 0.55, z)),
);
const sides = join(...three.map((up) => board(0.1, 0.12, 1.23).at(0.6, 0.75 + up, 0))).mirror("x");
const ends = join(...three.map((up) => board(1.12, 0.12, 0.1).at(0, 0.75 + up, 0.57))).mirror("z");
// Thin plates over the ends of the boards hold the corners together.
const corners = box(0.14, 0.44, 0.03).color(iron).at(0.59, 0.9, 0.622).mirror("x").mirror("z");
const shafts = board(0.09, 0.09, 1.1).at(0.44, 0.56, 0.95).mirror("x");

const wheel = join(
  drum(0.38, 0.1, 12).color(oak),
  ring(0.38, 0.12, 12).color(iron),
  drum(0.09, 0.2, 8).color(iron),
).turn("z", 90);
const wheels = wheel.at(0.8, 0.425, 0);
const axle = drum(0.05, 1.6, 8).color(iron).turn("z", 90).at(0, 0.48, 0);

export default {
  Bed: join(floor, sides, ends, corners, shafts, axle),
  WheelLeft: wheels,
  WheelRight: wheels.flip("x"),
};
```

The only refinement was a source edit: the wheels sank 6 cm below the ground,
so it moved every part up by that amount and changed nothing else. In a script that
is one edit at the end, such as `.up(0.06)` on each part.

That is the model for editing an existing prop: make the requested or observed
change in one focused refinement, then compare the new preview with the old one
to confirm nothing else moved. Use the pack's own palette names, which may differ
from Oak and Iron.
