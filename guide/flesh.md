# Flesh scripts: how they run here, sharing code, old models, and every word a script can use

The second half of this page is Flesh's own guide. Where it runs `flesh chair.ts` or gives it a flag, do this instead:

| Flesh's own command           | Here                                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| `flesh chair.ts`              | `create_model { code }`, later `refine_model { edits }`                |
| four sides in one picture     | `inspect_model { view: "review" }`, five sides, one of them from below |
| `--close seat`, `--only seat` | `inspect_model { node: "seat", view: "review" }`                       |
| `--from left`                 | `inspect_model { view: "left" }`                                       |
| `--at wave,0.7`               | `inspect_model { clip: "wave", seconds: 0.7 }`, or `play_model_clips`  |
| lines with `!` and `?`        | `notes` and `ideas` in `geometry`                                      |

A build returns one picture, from the front and a little to the side. Before you trust a model, take
`view: "review"`: backs and undersides go wrong unseen. `view: "contacts"` shows the places the checks
named, `"wireframe"` where the triangles go, and `"portrait"` a face.

## What a script can import

- `"flesh"`: every word below.
- The pack's modules, by name: `import { board } from "market_parts"`, without `./`.
- `"pack"`: `palette.Oak` is that colour of the pack's palette, `palette["Oak shadow"]` its shade
  and `palette["Oak highlight"]` its light one, where the palette has them.
  `references.front` is the picture called "Front" among those given in `referenceIds`, a PNG or JPEG;
  `references["<ID>"]` is the one with that ID. `const [front, side] = Object.values(references)` takes them in the
  order you gave them.
  `.at(0.5, 0.2)` is the colour half across and a fifth up, for `.paint`; `.width` and `.height` are its
  pixels and `.png` the picture itself.

Nothing else is there: no files, no network, no Node, no fonts of your own. What `console.log` prints comes back, the
last 4,000 characters. A script has up to 80,000 characters and a module 40,000. It ends after 3 minutes unless
`timeoutSeconds` allows more. Flesh's `model(bytes)` has no file to read here: another model's shape comes from a shared module, and the
model being changed is `"model"`, below.

## Sharing code

What two models share goes in a module that exports functions. Save it with `pack_module` as `market_parts`; its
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

Changing a module rebuilds nothing: `build_models { module: "market_parts" }` rebuilds the models made with
an older version. Work out sizes that meet from the same numbers, as above, not from guesses that happen to
fit. A change of `WIDE` then keeps every joint.

## Two ways to measure

In a script Y is up and the front faces +Z. CatKit measures every model with Z up and the front
facing −Y: `[x, y, z]` in your script is `[x, -z, y]` in `bounds`, in `checks` and in `acceptance`.
So `size.height` is your Y, a `pivot` or `grid` on `z` is your Y, and `y: "min"` is your front.
`notes` speak of places as your script does, except where they say "(Z up)". Scenes are Y up, as scripts are.

## Changing and asking

- The script is the model. `edits` replace exact text in the saved script, which
  `pack_context { modelId }` shows. `code` with `rebuild: true` replaces all of it, and `edits: []` runs
  it again as it is, such as after a change to its acceptance.
- `query_model` answers a question about any saved GLB, and saves nothing:
  `import model, { parts, clips, bones, sockets } from "model"; console.log(parts, model.lid.bounds)`.
  `model` has the shape of every part by name, `"arm.hand"` for one inside another.
- Look at a change from the same view as before, or a new angle passes for a better shape.

## Old models and finished files

A model made with a Python script, an import and a scan all have a GLB and no script that runs here. The GLB stays
as good as it was. To change one, send `refine_model { code }` without `rebuild`. The script gets the file as `"model"`
and exports what changes:

```ts
import model from "model";
import { mix, moving } from "flesh";

export default moving(model, {
  parts: {
    leaf: model.leaf.paint((_, here) => mix(here.color, "#3f6f8c", 0.7)), // recoloured
    handle: model.handle.scale(1.3), // larger
  },
});
```

Print the names first with `query_model`. `leaf` is enough for `rig.leaf_joint.leaf` while no other part is called that.
`null` for a part takes it out. The rest stays as it was, with every clip, bone and socket, and `clips` beside
`parts` adds or replaces one. After
this the model has a script: send `edits` to it, or `code` to replace it. Either runs on the same file again. To change what a version already has,
select the version you imported with `edit_model { selectedRevisionId }` first. `notes` say what a changed part lost.

Where the change is to the form itself, write the model new and send it with `rebuild: true`.
`guide { topic: "moving" }` is a dictionary from Blender's Python to Flesh, for reading the old script while you do it.

## The pack's world

The picture of a build is close up on grey. The game shows the same model small, in its own light.
Build a piece of the game as a scene, save the game's camera as a shot and make it the pack's world:

`set_playground_camera { sceneId: "Night", position: [0, 3, 6], target: [0, 0.5, 0], fov: 50, shot: {"name":"Game","width":640,"height":360,"worldAt":[0,0,1]} }`

Every build then returns a second picture, the model in that scene at exactly that many pixels, and
`world` its size there. Judge in it whether the shape and its colours read; judge construction in the
first. What reads poorly wants lighter or darker colours, larger parts or fewer of them, not more light than the
game has. `build_models { world: true }` shows many models there at once, `world: false` skips it, and
`update_pack { world: null }` stops it.

## What went wrong for others

- **Two faces in one plane** flicker. Straps on a crate, a foot on the ground beside a sill, a band's lower edge at a lid's:
  move one 2 to 5 mm.
- **An open `loft` with black walls** is inside out. With `open: true` the order of a ring's points decides which side is
  out: turn it round.
- **A part under the ground.** Joints and tilted cards reach a little lower than you think. Lift them, or flatten with
  `.move(([x, y, z]) => [x, Math.max(y, 0), z])`.
- **Two parts of a figure pulled apart in a clip.** They need the same bones, or one skin: see the skill `characters`.
