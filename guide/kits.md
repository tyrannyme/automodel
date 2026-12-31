# Kits: pieces that snap together, with a grid, joints, hinges, named spots, a test build and ground tiles

## The grid and the pivot

- Choose the cell first, such as 2 m wide and 2.4 m tall, and write it in the pack's style. Every
  piece spans whole cells along each axis that tiles; trim, sills and frames stay inside them.
- Put the pivot where the grid lines cross, at the same place on all pieces of a kind: a wall starts
  at one end, on its centre line; a floor, which turns in place, has it
  in the middle. Quarter turns then land on the grid again. The origin of your script is the pivot.
- Declare both, so the checks measure every build:
  `acceptance: { grid: { x: 2, z: 2.4 }, pivot: { x: "min", y: "center", reason: "Starts at a grid point" } }`.
  Here z is up, as in every `acceptance`. Leave an axis out of `grid` if the piece must overhang there.
  A piece with something on one side only, such as shutters, is off centre there: give it `y: "any"`.
- Make each piece a model of its own, from one module: then each is checked against the grid. A kit in one file, as in
  Flesh's guide, shares one picture and draws faster, but only its size as a whole is checked. A scene places a
  piece of it with `part`.

## Joints

Two faces in the same place flicker in an engine, and come out black in some renderers, even in the dark between two
pieces.

- Leave out the faces a joint always hides, such as the ends of a wall.
- Where a piece can also stand at the edge of a build, cover its open end with another piece. A post
  a little wider and taller than the wall hides every corner, so no two walls have to cross there.
- Where a face must stay, let the pieces differ by a visible step, 5 mm or more, or let a rim of one reach over the
  other. Never leave them in one plane.
- An open shape has no inside, so nothing can be cut out of it. Build a door or a window from runs around the opening, and
  let its frame cover the edges, as the doorway below does.
- `finish` wears each piece by itself. Keep it low, around 0.3, or a dark edge shows at every seam.

```ts
// A hut kit on a grid of 2 m, 2.4 m tall. Walls and doorways start at a grid point and run along +X.
import { box, join, loft, socket, type Point, type Shape } from "flesh";

export const [CELL, TALL] = [2, 2.4];
export const frame = (shape: Shape) => shape.color("#6b4a30").wood();
export const plaster = (shape: Shape) => shape.color("#d9c7a3").stone();

/** A beam or panel along x, open at both ends: the next piece hides them. */
export const run = (start: number, end: number, deep: number, low: number, high: number) => {
  const ring = (x: number): Point[] => [
    [x, low, -deep / 2],
    [x, high, -deep / 2],
    [x, high, deep / 2],
    [x, low, deep / 2],
  ];
  return loft([ring(start), ring(end)], { open: true });
};

export const wall = () => ({
  frame: frame(join(run(0, CELL, 0.22, 0, 0.2), run(0, CELL, 0.22, 2.2, TALL))),
  panel: plaster(run(0, CELL, 0.16, 0.18, 2.22)),
});

export const doorway = () => {
  const jamb = box(0.1, 1.99, 0.2).stand();
  return {
    frame: frame(join(run(0, CELL, 0.22, 1.98, TALL), jamb.right(0.5), jamb.right(1.5))),
    panel: plaster(join(run(0, 0.52, 0.16, 0.02, 2.02), run(1.48, CELL, 0.16, 0.02, 2.02))),
    door_hinge: frame(box(0.88, 1.95, 0.06).round(0.01).stand().at(1, 0.01, 0)).pivot(0.56, 0, 0),
    socket_lamp: socket([1, 2.2, 0.11]),
  };
};

/** Wider, taller and deeper in the ground than the wall, so it covers every corner and open end. */
export const post = () => ({
  post: frame(
    box(0.26, TALL + 0.06, 0.26)
      .round(0.02)
      .stand()
      .down(0.01),
  ),
});
```

A piece is then `export default finish(wall(), 0.3)`. Sockets go around `finish`, not through it:

```ts
import { finish } from "flesh";
import { doorway } from "hut_kit";

const { socket_lamp, ...parts } = doorway();
export default { ...finish(parts, 0.3), socket_lamp };
```

## Parts that code turns

A door, lid or roof that opens is a part of its own with its `.pivot` on the hinge line, as `door_hinge` above. Name it for
what it does and ask for it in `acceptance.requiredParts`. It arrives in the engine as a node of that name, with clips or
without: turn the node, and say in the brief which way and how far. In an FBX with clips it hangs from a bone,
`door_hinge_joint`: turn that.

## Named spots

`socket_lamp: socket([1, 2.2, 0.11])` in the export is a place with a name and no shape, for what a scene or a game puts there.
`socket(place, out)` says which way its front looks: for the right end of a fence `[1, 0, 0]`. Names are
lower-case words, numbers and a side at the end, such as `socket_end_L`. List them in `requiredParts`.

In a scene, `{"modelId":"Lamp","attach":{"to":"<object ID>","spot":"socket_lamp"}}` hangs the lamp there, its origin on the
spot and its axes along the spot's. With `"with":"socket_base"`, a spot of the lamp meets it instead, the two face to face.
Moving the lamp detaches it.

For a whole run, save these arrays as `run.json` and run `catkit scene arrange Yard --arrays @run.json --pack Garden`.

```json
[
  {
    "shape": "chain",
    "position": [0, 0, 0],
    "spot": "socket_end_R",
    "with": "socket_end_L",
    "count": 4,
    "run": [
      { "modelId": "Fence", "count": 3 },
      { "modelId": "Corner", "count": 1 }
    ]
  },
  { "shape": "spots", "modelId": "Lamp", "onto": "Fence", "spot": "socket_light*" }
]
```

The chain repeats the run four times from the first position, then the second array fills each free matching spot on
every Fence. Read `fit` in the result to check the joins. After changing a model's spots, use
`catkit scene arrange Yard --pack Garden --reseat`.

## The test build

The checks see one model at a time, so a flaw between two pieces passes them all. Build one more
model from the same functions, put together as a game would: now the checks look for flickering
faces and gaps at every joint, and the picture shows whether the seams are clean.

```ts
import { finish, type Shape } from "flesh";
import { CELL, doorway, post, wall } from "hut_kit";

/** Stands a piece at a grid point, turned about its pivot. */
const placed = (piece: Record<string, any>, x: number, z: number, quarters = 0) =>
  Object.fromEntries(
    Object.entries(piece)
      .filter(([name]) => !name.startsWith("socket"))
      .map(([name, part]) => [
        name,
        (part as Shape).turn("y", quarters * 90, [0, 0, 0]).at(x * CELL, 0, z * CELL),
      ]),
  );

export default finish(
  {
    post_a: placed(post(), 0, 0),
    post_b: placed(post(), 1, 0),
    post_c: placed(post(), 2, 0),
    post_d: placed(post(), 0, -1),
    post_e: placed(post(), 2, -1),
    door: placed(doorway(), 0, 0),
    wall_a: placed(wall(), 1, 0),
    wall_b: placed(wall(), 0, 0, 1),
    wall_c: placed(wall(), 2, 0, 1),
  },
  0.3,
);
```

- Include every kind of joint once: in line, round a corner, stacked, and the open edge.
- It doesn't ship: `edit_model { modelId, role: "scene-support" }`.
- Rebuild it with the pieces after each change: `build_models { module: "hut_kit" }`.
- Then place the finished pieces in a scene with `arrange_playground`, whose `arrays` repeat a piece
  at the grid's spacing: that proves the pivots as well.
- `prepare_release { godot: true }` measures each piece's size, pivot and collision in Godot, if you have it.

## Ground tiles

A tile is a square sheet whose origin is the cell's centre at level zero, even for a raised one. Its borders lie on the
cell's edge, with heights in sixteenths of a metre, so that any two sides of one name match.

```ts
// Square ground tiles.
import { mesh, type Point } from "flesh";

/** `rows` of corner heights in metres, from the back (-z) to the front, over `size` metres. */
export const tile = (
  size: number,
  rows: number[][],
  color: (across: number, down: number) => string,
) => {
  const cells = rows.length - 1;
  const step = size / cells;
  const points = rows.flatMap((row, r) =>
    row.map((y, c): Point => [c * step - size / 2, Math.round(y * 16) / 16, r * step - size / 2]),
  );
  const at = (c: number, r: number) => r * (cells + 1) + c;
  const faces = Array.from({ length: cells * cells }, (_, k) => {
    const [c, r] = [k % cells, Math.floor(k / cells)];
    return [at(c, r), at(c, r + 1), at(c + 1, r + 1), at(c + 1, r)];
  });
  const cell = (v: number) => Math.floor((v + size / 2) / step);
  return mesh(points, faces).paintFaces(([x, , z]) => color(cell(x), cell(z)));
};
```

An 8 m bank, high at the back, with grass on its upper two rows:

```ts
import { tile } from "ground";

const rows = Array.from({ length: 9 }, (_, r) => Array<number>(9).fill(1 - r / 8));
export default { bank: tile(8, rows, (_, down) => (down < 2 ? "#7da24e" : "#b8a277")) };
```

Its `acceptance` names the sides, in measuring axes: `yMin` is the front and `yMax` the back.

```json
{
  "grid": { "x": 8, "y": 8 },
  "edges": { "xMin": "rise", "xMax": "rise", "yMin": "low", "yMax": "high" }
}
```

Give matching sides the same name and the same heights; a sequence read backwards also passes. A step or an overhang you
model by hand passes too, as long as every border point stays on the cell's edge.

To lay out ground, pass a map in `--arrays`. Columns go right (+X), rows toward the front (+Z), and `position` is the first
cell's centre. A dot leaves a hole, and 1, 2 or 3 after a symbol turns it that many quarters, counter-clockwise
from above.

```json
[
  {
    "shape": "map",
    "position": [0, 0, 0],
    "legend": { "g": "Grass", "b": "Bank" },
    "rows": ["b b b .", "g g g .", "b2 b2 b2 ."]
  }
]
```

- **Levels.** A raised side meets a flat tile of another map at that height, as long as one of
  the two sides has no name. Leave `yMax` of a 1 m ledge unnamed, put dots where the upper
  level goes, and lay that with a second map whose position has Y one metre higher.
- **Paths and shores.** Give a side that a path crosses a name of its own, such as `path`, and the
  check finds every place where a path ends at plain grass. A beach needs three tiles: straight, a
  point where the land is one corner, and a bay where the water is.
- **Ponds.** The scene has a floor at level 0 that hides what lies lower. If the deepest
  tile goes to −0.75, start the map at `[0, 0.75, 0]` and raise the water and the props with it.

The map becomes ordinary objects, 1,000 new ones per call at most. A `spots` array after it fills their mounts. Read `fit`
for seams, by row and column.
