# Flesh scripts: how they run here, sharing code, old models, and every word a script can use

The second half of this page is Flesh's own guide. Where it runs `flesh chair.ts` or gives it a flag, do this instead:

| Flesh's own command           | Here                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `flesh chair.ts`              | `model_build { models: [{ model: "Chair", code }] }`, later `model_refine`    |
| four sides in one picture     | `model_inspect { model, view: "review" }`, five sides, one of them from below |
| `--close seat`, `--only seat` | `model_inspect { model, node: "seat", view: "review" }`                       |
| `--from left`                 | `model_inspect { model, view: "left" }`                                       |
| `--at wave,0.7`               | `model_inspect { model, clip: "wave", seconds: 0.7 }`, or `model_play`        |
| lines with `!` and `?`        | `notes` and `ideas` in `geometry`                                             |

A build returns one picture, from the front and a little to the side. Before you trust a model, take
`view: "review"`: backs and undersides go wrong unseen. `view: "contacts"` shows the places the checks
named, `"wireframe"` where the triangles go, and `"portrait"` a face.

## What a script can import

- `"flesh"`: every word below.
- The pack's modules, by name: `import { board } from "market_parts"`, without `./`.
- `"pack"`: `palette.Oak` is that colour of the pack's palette, `palette["Oak shadow"]` its shade
  and `palette["Oak highlight"]` its light one, where the palette has them.
  `references.front` is the picture called "Front" among those given in `references`, a PNG or JPEG;
  `references["<ID>"]` is the one with that ID. `const [front, side] = Object.values(references)` takes them in the
  order you gave them.
  `.at(0.5, 0.2)` is the colour half across and a fifth up, for `.paint`; `.width` and `.height` are its
  pixels and `.png` the picture itself.

Nothing else is there: no files, no network, no Node, no fonts of your own. What `console.log` prints comes back, the
last 4,000 characters. A script has up to 80,000 characters and a module 40,000. It ends after 3 minutes unless
`timeoutSeconds` allows more. Flesh's `model(bytes)` has no file to read here: another model's shape comes from a shared module, and the
model being changed is `"model"`, below.

## Sharing code

What two models share goes in a module that exports functions. Save it with `module_save` as `market_parts`; its
first line says what it is for.

```ts
// Wood and iron for the market's props.
import { box, drum, join, type Shape } from "flesh";

export const wood = (shape: Shape) => shape.color("#a9744a").wood("brushed");
export const iron = (shape: Shape) => shape.color("#4f535c").metal(0.5);

/** A board standing on the ground: `wide` along x, `deep` along z. */
export const board = (wide: number, tall: number, deep: number) =>
  wood(
    box(wide, tall, deep)
      .round(Math.min(wide, tall, deep) * 0.15)
      .stand(),
  );

/** An iron strap with a bolt at each end, facing the front. */
export const strap = (wide: number, tall = 0.05) => {
  const bolt = drum(0.012, 0.01, 8)
    .tilt(90)
    .at(wide / 2 - 0.03, 0, 0.008);
  return iron(join(box(wide, tall, 0.012).round(0.004), bolt.mirror()));
};
```

A model is then a few lines:

```ts
import { finish, join } from "flesh";
import { board, strap } from "market_parts";

const [WIDE, TALL] = [0.6, 0.5];
const side = join(...[0, 1, 2].map((k) => board(WIDE - 0.02, 0.15, 0.03).up(0.015 + k * 0.16)));
const walls = side.front(WIDE / 2 - 0.025).around(4);
const posts = board(0.06, TALL, 0.06).corners(WIDE - 0.06, WIDE - 0.06);
const floor = board(WIDE - 0.05, 0.03, WIDE - 0.05).up(0.03);
const straps = strap(WIDE - 0.02)
  .up(0.09)
  .front(WIDE / 2 - 0.001)
  .around(4);
export default finish({ body: join(walls, posts, floor), straps }, 0.4);
```

Changing a module rebuilds nothing: `model_refine { module: "market_parts" }` rebuilds the models made with
an older version. Work out sizes that meet from the same numbers, as above, not from guesses that happen to
fit. A change of `WIDE` then keeps every joint.

## One way to measure

In a script Y is up and the front faces +Z. `bounds`, `checks`, `notes`, `acceptance` and scenes speak of places in the
same way: `size.height` is your Y, `grid.y` the height of a cell, and `pivot: { z: "max" }` your front.

## Changing and asking

- The script is the model. `edits` replace exact text in the saved script, which
  `model_show { models: ["Crate"] }` shows. `model_build` replaces all of it, and `model_refine` with neither
  `edits` nor `code` runs it again as it is, such as after a change to its acceptance.
- `model_query` runs a script that answers a question about any saved GLB, and saves nothing:
  `import model, { parts, clips, bones, sockets } from "model"; console.log(parts, model.lid.bounds)`.
  `model` has the shape of every part by name, `"arm.hand"` for one inside another.
- Look at a change from the same view as before, or a new angle passes for a better shape.

## Old models and finished files

A model made with a Python script, an import and a scan all have a GLB and no script that runs here. The GLB stays
as good as it was. To change one, send `model_refine { models: [{ model, code }] }`. The script gets the file as `"model"`
and exports what changes:

```ts
import model from "model";
import { mix, moving } from "flesh";

export default moving(model, {
  parts: {
    leaf: model.leaf.paint((_, here) => mix(here.color, "#3f6f8c", 0.7)), // recoloured
    handle: model.handle.up(0.1), // higher
  },
});
```

Print the names first with `model_query`. `leaf` is enough for `rig.leaf_joint.leaf` while no other part is called that.
`null` for a part takes it out. The rest stays as it was, with every clip, bone and socket, and `clips` beside
`parts` adds or replaces one. After
this the model has a script: send `edits` to it, and they run on the same file again. New `code` starts from what the version already has: to start
from the import once more, make it the current version first, with `current` in `model_edit`. `notes` say what a changed part lost.

A model from elsewhere is often one part made of many loose pieces, and open instead of solid, where `keep` and `cut` can't
work. These can, and the rest keeps its texture coordinates and materials:

```ts
const body = model.body;
for (const { number, size, center, faces } of body.pieces()) console.log(number, size, center, faces); // from 1
body.withoutPiece(2); // without the buckle
body.withPiece(2, body.piece(2).up(0.1)); // with it higher
body.cutFaces(([x, y, z]) => y > 1.7); // whole faces go, by their middle
body.keepFaces(([x, y, z]) => y > 1.7); // or only they stay
body.move(([x, y, z]) => (z < -0.08 ? [x, y, z / 2 - 0.04] : [x, y, z])).smooth().weighted(); // a shorter heel
body.uv(([x, y, z], { uv }) => (y > 1.7 ? [0.12, 0.9] : uv!)); // there, the colour of one place in the texture
body.trim([0, 0, 0], [1, 0, 0]).mirror("x").weld(); // the half at x <= 0 on both sides, without a seam
const { rest, part } = body.section([0.55, 1.2, 0], [1, 0, 0], 0.08); // the hand off its arm, both ends closed
```

Each gives a new shape for `parts`. The direction of `trim` points to the side that goes, that of `section` to its `part`,
and the last number is how far around the middle the cut reaches, so the body beside an arm stays whole. Pieces are told apart in the pose at rest, and a change can number them anew: take
them all from the same `body`. A remark's `piece` has the same number on the version the person saw.
A texture that you don't paint on stays as it is in the file, a JPEG too. `.move` drops the shading that came with the
file, and `.smooth().weighted()` gives a soft form its shading back.

**Something that is only painted** goes with `.retouch`, such as the shadow that a removed buckle left in the texture. It
paints on the picture that is there, in the coordinates of `.uv`, from the bottom left. A clean place beside the spot has the right grain:

```ts
body.uv(([, y, z], { uv }) => { if (y > 1 && z > 0.1) console.log(uv); return uv!; }); // where the spot is
body.retouch(([u, v], { at }) => (u > 0.4 && u < 0.46 && v > 0.2 && v < 0.3 ? at(u - 0.08, v) : undefined));
```

`at` reads the picture as it was, and `undefined` leaves a pixel alone. Every face that uses the same place of the texture
changes with it, so look at the whole model after it. For one loose piece: `body.withPiece(2, body.piece(2).retouch(f))`.

**Try before you save.** `model_refine` with `save: false` runs the script, checks the model and draws it, and saves nothing.
`console.log` in it says what you want to know of the result. When it is right, send it again without `save`.

Did you change the file with another program? `model_import { files: ["crate.glb"], model: "Crate", note: "Rounder lid", code: "@fix.ts" }`
keeps what made it with the new version.

Where the change is to the form itself, write the model new and send it with `model_build`.
`guide { topic: "moving" }` is a dictionary from Blender's Python to Flesh, for reading the old script while you do it.

## The pack's world

The picture of a build is close up on grey. The game shows the same model small, in its own light.
Build a piece of the game as a scene, save the game's camera as a shot and make it the pack's world:

`scene_shot { name: "Game", scene: "Night", position: [0, 3, 6], target: [0, 0.5, 0], fov: 50, width: 640, height: 360, world: [0, 0, 1] }`

Every build then returns a second picture, the model in that scene at exactly that many pixels, and
`world` its size there. Judge in it whether the shape and its colours read; judge construction in the
first. What reads poorly wants lighter or darker colours, larger parts or fewer of them, not more light than the
game has. `world: true` in a build of many models shows them there too, `world: false` skips it, and
`pack_edit { world: null }` stops it.

## What went wrong for others

- **Two faces in one plane** flicker. Straps on a crate, a foot on the ground beside a sill, a band's lower edge at a lid's:
  move one 2 to 5 mm.
- **An open `loft` with black walls** is inside out. With `open: true` the order of a ring's points decides which side is
  out: turn it round.
- **A part under the ground.** Joints and tilted cards reach a little lower than you think. Lift them, or flatten with
  `.move(([x, y, z]) => [x, Math.max(y, 0), z])`.
- **Two parts of a figure pulled apart in a clip.** They need the same bones, or one skin: see the skill `characters`.
