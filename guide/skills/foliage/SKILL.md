---
name: foliage
description: Grass, bushes, leafy trees, ivy and ferns from cutout cards, light enough to repeat by the hundred. Read it for any plant that should look soft or full of leaves.
---

# Foliage

Soft plants are **cards**: a few flat sheets with a picture of leaves, clear between them. Flesh's guide has twigs, ivy and ferns, under "Leaves".

- In a faceted low-poly pack plants are solid shapes, a pine of three cones. Voxel packs use voxels. Match the plants the pack has.
- Fewer, fuller cards. Overlapping clear pixels cost more than triangles. Tuft 12 to 30 triangles, bush 50 to 200, tree crown
  200 to 1,000 on a trunk of 100 to 300.
- Big leaves with air between them. Under three pixels wide they vanish from afar.
- Dark at the root and inside, light at the tips. That range is what makes a crowd of cards look round.
- Real sizes beside a person of 1.8 m: grass to the ankle or knee, leaves from a few centimetres to a hand.

## A tuft of grass

```ts
import { ball, curve, join, plate, random } from "flesh";

const chance = random(4);
const outline = curve(
  [
    [-0.018, 0],
    [-0.016, 0.16],
    [0, 0.34],
    [0.016, 0.16],
    [0.018, 0],
  ],
  3,
  { closed: true },
);
const blade = plate(outline, 0.003).color("#4d6b2c", "#a3bd55").leaf();
const fan = join(
  ...Array.from({ length: 9 }, (_, k) =>
    blade
      .scale(1, chance(0.6, 1), 1)
      .lean((k - 4) * 6 + chance(-4, 4))
      .right((k - 4) * 0.022)
      .front((k % 2) * 0.004),
  ),
);
const sheet = fan.card({ name: "grass", size: 256, faces: [1, 2] });
const tuft = join(
  ...Array.from({ length: 6 }, (_, k) =>
    sheet
      .tilt(14 + (k % 3) * 9)
      .front(0.03)
      .spin(k * 60 + chance(-12, 12))
      .scale(chance(0.85, 1.1)),
  ),
);
export default { tuft: tuft.lit(ball(0.3).up(0.05)).up(0.01) };
```

## A bush or a crown

Model a clump of leaves, make it a card, and lay copies over a ball, each **tipped off** the surface. Laid flat on the ball they make a
smooth green egg. A dark ball inside closes the gaps.

```ts
import { ball, curve, join, plate, random, tube, type Point } from "flesh";

const chance = random(4);
const limb = (points: Point[], thick: number[]) => tube(points, thick, 8, { smooth: 3 });
const trunk = join(
  limb(
    [
      [0, 0.01, 0],
      [0.02, 0.3, 0],
      [0.04, 1.1, 0],
      [-0.02, 2.4, 0.02],
    ],
    [0.2, 0.17, 0.13, 0.08],
  ),
  limb(
    [
      [0.02, 1.5, 0],
      [-0.55, 2.3, 0.1],
    ],
    [0.08, 0.03],
  ),
  limb(
    [
      [0.02, 1.7, 0],
      [0.6, 2.5, -0.1],
    ],
    [0.08, 0.03],
  ),
)
  .color("#6b4c35")
  .bark();

const leaf = plate(
  curve(
    [
      [0, 0],
      [0.032, 0.04],
      [0, 0.11],
      [-0.032, 0.04],
    ],
    3,
    { closed: true },
  ),
  0.003,
).leaf();
const tones = ["#3e6b2f", "#54823a", "#7ba548"];
const clump = join(
  ...Array.from({ length: 34 }, (_, k) => {
    const [turn, out] = [k * 2.4, 0.17 * Math.sqrt(k / 34)];
    const place: Point = [Math.sin(turn) * out, Math.cos(turn) * out, k * 0.0006];
    return leaf
      .color(tones[k % 3]!)
      .turn("z", (-turn * 180) / Math.PI + chance(-25, 25))
      .at(...place);
  }),
).card({ name: "leaves", size: 256, faces: [2, 2] });

/** `count` clumps over a ball, from the top down to `low` degrees above the middle. */
const mass = (radius: number, count: number, at: Point, low = -25) =>
  join(
    ...Array.from({ length: count }, (_, k) => {
      const rise = 80 - (k / (count - 1)) * (80 - low);
      const card = clump
        .scale(radius * chance(2.6, 3.4))
        .turn("z", chance(0, 360))
        .tilt(k % 2 ? 38 : -30);
      return card
        .front(radius)
        .tilt(-rise)
        .spin(k * 137.5);
    }),
  ).at(...at);

const crowns: [radius: number, count: number, at: Point][] = [
  [0.62, 40, [0, 2.75, 0]],
  [0.45, 26, [-0.62, 2.4, 0.1]],
  [0.45, 26, [0.66, 2.6, -0.1]],
];
const leaves = join(...crowns.map(([radius, count, at]) => mass(radius, count, at))).lit(
  ball(1.1).up(2.6),
);
const hearts = crowns.map(([radius, , at]) =>
  ball(radius * 0.86, 10)
    .at(...at)
    .color("#2f4d28")
    .leaf(),
);
export default { trunk, crown: join(leaves, ...hearts) };
```

- Two to five masses of different sizes make a crown. One ball is a lollipop.
- Each branch ends inside its mass, or the crown floats and the check fails it.
- For a bush, one `mass(0.32, 40, [0, 0.28, 0], -5)` with its heart. Clumps reach lower than the ball: lift it until nothing goes under
  the ground.
- `.lit()` comes last, over all cards at once, and before the hearts join.
- Ivy, moss and leaves on a wall stand 3 to 5 mm off it.
- Don't animate wind. Engines sway leaves in a shader. Cards get no collision shape, a tree collides as its trunk.

**Judge it**: one soft mass, light above and dark inside, no straight edge of a card, no thin line from the side.
