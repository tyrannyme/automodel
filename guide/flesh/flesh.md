# Flesh scripts: how they run here, and every word they can use

You write a TypeScript script, `blender_create_model` or `build_models` runs it, and the answer has a
picture, measurements and checks. The tools keep their names from Blender; no Blender runs. Where the
second half of this page runs `flesh chair.ts` or gives it a flag, do this instead:

| Flesh's own command           | Here                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `flesh chair.ts`              | `blender_create_model { code }`, later `blender_refine_model { edits }`        |
| four sides in one picture     | `blender_inspect_model { view: "review" }`, five sides, one of them from below |
| `--close seat`, `--only seat` | `blender_inspect_model { node: "seat", view: "review" }`                       |
| `--from left`                 | `blender_inspect_model { view: "left" }`                                       |
| `--at wave,0.7`               | `blender_inspect_model { clip: "wave", seconds: 0.7 }`, or `play_model_clips`  |
| lines with `!` and `?`        | `notes` and `ideas` in `geometry`                                              |

## What a script can import

- `"flesh"`: every word below.
- The pack's modules, by name: `import { crate } from "market_parts"`. `pack_module` saves one, as
  TypeScript that exports functions. Changing a module rebuilds nothing: `build_models { module: "market_parts" }`
  rebuilds the models made with an older version. A module in Python is for Blender's models only.
- `"pack"`: `palette.Oak` is that colour of the pack's palette, `palette["Oak shadow"]` its shade
  and `palette["Oak highlight"]` its light one, where the palette has them. `references[id]` is a picture given in `referenceIds`, as
  PNG or JPEG: `.at(0.5, 0.2)` is the colour half across and a fifth up, for `.paint`, and `.width`
  and `.height` are its pixels.

Nothing else is there: no files, no network, no Node, no fonts of your own. What `console.log` prints comes back, the
last 4,000 characters. A script ends after 3 minutes unless `timeoutSeconds` allows more.

## Two ways to measure

In a script Y is up and the front faces +Z. CatKit measures every model with Z up and the front
facing −Y: `[x, y, z]` in your script is `[x, -z, y]` in `bounds`, in `checks` and in `acceptance`.
So `size.height` is your Y, a `pivot` or `grid` on `z` is your Y, and `y: "min"` is your front.
Only `notes` speak of places as your script does.

## Changing and asking

- The script is the model: there is no scene to run more code on. `edits` replace exact text in the
  saved script, which `pack_context { modelId }` shows. `code` with `rebuild: true` replaces all of
  it, and `edits: []` runs it again.
- A finished file, such as an import, has no script. `blender_refine_model { code }` without `rebuild`
  changes it: `import model from "model"` has its shapes by name, each in place with its colours and
  pictures, and the script exports what changes:
  `export default moving(model, { parts: { wheel: model.wheel.scale(1.1), horn: null } })`. The rest
  stays as it was, with every clip, bone and socket, and `clips` beside `parts` adds or replaces one.
  Later `edits` change that script, which runs on the same file again.
  `import { parts, clips, bones, sockets } from "model"` tells what the file has, and `notes` say what a
  changed part lost. A new skeleton is Blender's to make.
- `blender_query_model` answers a question about any saved GLB:
  `import model, { parts, clips, bones, sockets } from "model"; console.log(parts, model.lid.bounds)`.
  `model` has the shape of every part by name, `"arm.hand"` for one inside another.
- `blender_inspect_model { view: "contacts" }` shows the places the checks named, then gaps and crossings.
  Use `view: "wireframe"` to see where the triangles go. There is no `.blend` file.
- `guide { topic: "character-animation" }` was written for Blender: its numbers for timing, weight and
  steps hold here, its functions and frame rates don't. A clip is `moving` below, and `loop: true` closes it.
- Figures of one pack share a skeleton and clips through a module that exports a function of the
  bones: `person(1.7)` below, in "People, and clips many figures share". Its names are those of
  CatKit's humanoid, so scenes and engines treat both alike.
- Ground tiles, voxels and Poly Haven textures are not there yet. Say so rather than faking one.

## The pack's world

The picture of a build is close up on grey. The game shows the same model small, in its own light.
Build a piece of the game as a scene, save the game's camera as a shot and make it the pack's world:

`set_playground_camera { sceneId: "Night", position: [0, 3, 6], target: [0, 0.5, 0], fov: 50, shot: {"name":"Game","width":640,"height":360,"worldAt":[0,0,1]} }`

Every build then returns a second picture, the model in that scene at exactly that many pixels, and
`world` its size there. Judge in it whether the shape and its colours read; judge construction in the
first. `build_models { world: true }` shows many models there at once, `world: false` skips it, and
`update_pack { world: null }` stops it.
