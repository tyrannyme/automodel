# What a release holds

`pack release` writes a ZIP. Games and shops read it, so its files and fields stay as they are here. This page also says how [collision](#collision), and [names of parts and FBX copies](#names-meshes-and-fbx), are made.

| Path | What | When |
| --- | --- | --- |
| `GLB/<folder>/<slug>.glb` | A model's current version, with its textures and its collision | always |
| `FBX/<folder>/<slug>.fbx` | The same as FBX | unless the pack or `--no-fbx` leaves them out |
| `VOX/…`, `Blend/…` | The voxels and the Blender file of a version that has them, with `Blend/.gdignore` beside the latter | |
| `Previews/<folder>/<slug>.png` | The model from the front, side, back and top, in one picture | always |
| `Textures/<slug of the picture>.png`, `.jpg` or `.webp` | Each different base colour picture in the GLBs, once, by the name it has there: `model import` names a glTF's after its file. Another picture with the same name gets `-2` | when they have some |
| `Scenes/<slug of the scene>.glb`, `.png`, `.json` | The release's scene: its models, terrain and water; its picture, 1,920 × 1,080; its camera, shots, light, objects and effects. It is the chosen one, or the first, of the scenes with visible objects | not in a draft of some models, or while every scene is empty |
| `Scenes/<slug of the scene>.hdr` or `.exr` | The sky that lights it | when it has one |
| `effects/<set>.fx.json`, `effects/<set>/<effect>.tscn`, `effects/godot_effects.gd` | Each effect set, a Godot scene for each effect, and the script that plays them | not in a draft of some models |
| `LICENSE.txt` | [The licence](#the-licence) | when the pack has one |
| `README.txt` | For a person: what a draft lacks, the pack's `notes`, what is in the folders, the licence in a line, the sky's maker, how clips, skeletons, expressions, vertex colours and collision work in an engine where the pack has them, and every model with its clips and its collision | always |
| `manifest.json` | For a program: [below](#manifestjson) | always |

Models with the role `scene-support` aren't in it. They are in the scene's picture, and `README.txt` and `manifest.json` name them.

## The licence

- `CC0-1.0`, `CC-BY-4.0` and `CC-BY-SA-4.0`, or a plain spelling of them such as `cc by 4.0`, become the whole official text, with a line before it that names the pack and the licence.
- Only letters and digits count in a name, so `"CC0-1.0"` with its quotation marks is known too.
- **Any other name is refused** where it is set, by `pack create` and `pack edit`: `MIT` alone says no terms. It is `bad_input`, and the message names the three known ones and says that any other licence needs its whole text. A name is one line of up to 60 characters and 6 words without a colon or a slash.
- JSON, such as `"MIT"` in quotation marks or `{"license":"MIT"}`, is refused in the same way, however long it is.
- Anything else is a text, and is written as it is.
- A pack that has such a name already, from an older version or a backup, keeps it and can be released. `pack check` warns of it.
- **Without a licence** a release is refused. A draft is made: it has no `LICENSE.txt`, never an empty one, `README.txt` says that no licence is given, and the answer says so in `notes`, with the command that sets one.

## manifest.json

It starts with `"format":"automodel-store-pack"` and `"version":1`, as programs know it by these, and has `pack`, `release`, such as `1.1-wip`, `wip` with its `problems`, `partial`, `effectSets`, `effectPlayer`, `pieces`, `scene` and `files`.

- **`partial`**, in a draft of some models: `{"models":4,"of":5,"leftOut":["Hinged door"]}`. Its `release` ends in `-wip-partial`.
- **`hasFbx`** is `false` in a release without FBX, and else isn't there. `effectSets` have `set`, `version`, `file` and `effects`, and `scene` has `omittedModels` for those that the picture alone shows.
- **`pieces`**: a model each. All have `modelId`, `name`, `revisionId`, `revisionNote`, `revisionCreatedAt`, `source`, `collision`, `triangles`, `materials`, `parts`, `hasBlend` and `files`. The others are there when there is something to say:

| Field | What |
| --- | --- |
| `provenance`, `polyhaven` | Where it came from, and what of it is Poly Haven's |
| `spots` | Its sockets, `name` and `position` |
| `clips` | `name`, `seconds`, `loop`, and for one that moves the `Root` bone `rootMotion`: the `distance`, and the `travel` as X, Y and Z |
| `expressions` | The names of its morph targets |
| `skeleton` | `humanoid`, for a character on the standard skeleton. Any other skeleton isn't named |
| `vertexColors` | `true` if some of its colour is on the mesh itself, as on anything that a script paints |
| `rootName` | The name of the GLB's scene, if the pack keeps the names of parts |
| `tile` | For a model with `edges` in its `acceptance`: `size`, `quads` along a side, `heights` of the grid's points in sixteenths of a metre, `kinds`, the material of each cell, and `edges`. Rows go from the front to the back, and `yMin` is the front's name and `yMax` the back's, not `zMax` and `zMin` |
| `tileOmission` | Why such a model has no `tile` |

`collision` says [the shape](#collision), its size in metres and the GLB's `node` that holds it. `parts` has each named mesh node once, in the GLB's order, and `triangles` counts what is drawn, without collision. A model with a skeleton has one capsule and no `shape` beside `moving`, and one whose parts move has a shape for each of them in `moving`, and `shape` for those that stay, if there are any.

- **`files`**: every other file of the ZIP, with `path`, `bytes`, `sha256`, `kind`, and for a model's the `modelId` and `revisionId`. `sourcePath` is the file's path in the pack's folder, for those that are there as they are. A picture in `Textures/` has the kind `atlas`, and `extractedFrom` lists the GLBs that have it.

`Scenes/<slug>.json` starts with `"format":"automodel-showcase-scene"` and `"version":1`. Places are Y up, in metres, and rotations are quaternions. An object that has colours of its own has them in the scene's GLB too.

## What is the same each time

The same versions and settings give the same GLBs, FBXs, texts and scene, whatever the computer. Pictures can differ by a pixel.

## Collision

Every piece's GLB in a release gets collision, so it has physics in Godot with no
manual step. It ships as the `OMI_physics_shape` and `OMI_physics_body` glTF
extensions, which Godot 4.7.2 imports as a `StaticBody3D` with a `CollisionShape3D`
for a static piece, both in the editor and with `GLTFDocument` at runtime.
Other engines ignore the extensions, so they see
empty nodes: one `Collision` node, and for a jointed piece one `<part> collision`
node under each moving part, which moves with it. A hull or triangle mesh lives
in a glTF mesh that no node draws. The version in the pack is unchanged, so a GLB in a release differs from its version, and
`manifest.json` has the hash of the one in the ZIP. FBX and Blender files have no collision.

Without a choice the shape is picked by filling a 32-cell grid along the piece's longest side, counting
everything the outside can't reach as solid. So parts may overlap, a hollow crate is solid, and an arch or an open bin stays open:

- **Box:** the piece fills at least 85% of its bounding box, or is flat.
- **Triangle mesh:** ground, meaning at least 1 m across and no taller than a quarter
  of its width and of its depth, which should follow its surface. Also any piece that
  fills less than 60% of its convex hull, such as an open bin or a gate, since a hull
  would block its openings. It keeps at most 4,000 triangles, merging vertices on a
  grid when it has more, and can only be static. Its faces collide from the front only.
- **Convex hull:** everything else, with at most 64 points.

Cutout cards (grass, leaves, vines) are left out of fitting, so a
tree's shape comes from its trunk; a piece
of nothing but cards, such as a grass tuft, gets none. A shape picked by hand covers
everything, and the pack check holds a fitted shape to what it was fitted to.

Pieces that move get collision that stays right while they move:

- **Jointed pieces**: a node moves when
  some clip's keys take it off its rest pose. Each such node gets one shape for its
  part and every part riding on it that no clip moves by itself, such as a door's leaf
  with its handle. The shape sits on a node under that part with no OMI motion, so Godot
  imports it as a `StaticBody3D` under the part's node. Parts no clip moves, such as the
  door's frame, share one static shape as above. A moving triangle mesh could end up with
  something inside it, so a moving part that would get one gets its convex hull instead. A part some clip scales to nothing, to pop in or vanish,
  gets no shape, and neither does what hangs from it: its body would have no size.
- **Skinned pieces**: one capsule on a
  kinematic body at the root, sized from the rest pose, with the skinned mesh where its
  joints carry it and anything attached to the skeleton. It is as tall as the piece;
  its radius is the median, across 16 horizontal slices, of how far the piece reaches
  from its upright axis, so arms held out in a T-pose don't widen it. When that radius
  is more than half the height, as for a long quadruped, the piece gets its box
  instead. It gives a character a body, and doesn't follow the limbs.

A moving part's body is static because it has to be in the right place whatever moves the
part. Measured in headless Godot 4.7.2 with a door and a lift, moved by a clip, by code and
with the whole model moved, under both of its physics engines:

| Body under the part | Where it is | What it carries and pushes |
| --- | --- | --- |
| `StaticBody3D` (no motion) | With the part, always | Characters on a lift. A resting `RigidBody3D` under GodotPhysics, not under Jolt |
| `AnimatableBody3D` (`kinematic`) | Where the part was at first: an open door still blocks | Nothing |
| The same, with Sync to Physics off | With the part, always | Both, except that GodotPhysics leaves a resting body in the air when its lift goes down. The format can't switch it off |
| `AnimatableBody3D` as the part's own node | Left behind when the whole model moves, or code moves the part between physics frames | Both while it is right, but Godot drops the part's mesh |

`PhysicsServer3D.body_set_mode` with `BODY_MODE_KINEMATIC` makes the static body behave as
the third row does, and the release's README gives that line. A skinned piece's body stays
`kinematic`: a game moves a character inside a `CharacterBody3D`, and a static body that came
along would throw that character across the level.

Pieces whose geometry can't be read, such as compressed meshes, get none, and so do
ones that already carry these extensions.

`collision` of `model edit` overrides the shape: `box`, `convex`, `trimesh` or `none`, and `null` for fitting again. Box and convex hull apply to every shape the piece
gets, moving ones and a skinned body included; a triangle mesh applies to the static parts and gives moving ones their hulls. It isn't part of the version, so changing
it needs no new review.

## Names, meshes and FBX

- **A part never has the name of the GLB's root.** Godot names the root after the file, so in `crate.glb` a part named `crate` becomes `crate_part`, or `crate_part2` if that is taken.
  Bones and the saved version keep their names. With `pack edit --keep-part-names` the root becomes `crate_root` instead, and the manifest has it as `rootName`.
- **The texture coordinates that a material uses come first**: `TEXCOORD_0`, then `TEXCOORD_1` when it uses two, as some engines read only the first set.
- **An FBX** is binary FBX 7.4, made from the GLB, with one take for each clip and its pictures inside. It is right-handed with Y up and the view along −Z, and says 100 centimetres for a unit, so vertices, pivots and motion stay in metres.
  Maps that can't follow the colour texture's coordinates, or that a Phong material can't carry, such as metallic and roughness, are left out. `model export` names them in `leftOut`.
- For clips keyed at 24 frames a second, bake at 24 or a multiple in Godot. For Unreal, export [a file for each clip](README.md#files-it-writes).

## Checked in Godot

`pack check --godot` loads the current version of every ready model in Godot, as a release ships it, with its collision, and plays its clips, from the FBX too. An error while importing is one of the failures, not the only one.

| | Fails | Warns |
| --- | --- | --- |
| Place | The lowest point, or the centre seen from above, is more than 1 cm from the origin. With a [`pivot`](../format-2/pack.md) in the `acceptance`, that point of its bounds counts instead. So a piece that hangs or turns elsewhere needs one | A side offers a clearly larger flat contact than the base, so it seems to lie on its side. Not with a `pivot` or `grid` |
| Size | It is over its triangle budget. With a `grid`, it doesn't span whole cells, within 2 mm | Its largest side is outside 5 cm to 100 m |
| Collision | A shape wasn't imported: on a `StaticBody3D`, for a moving part under that part, and for a skinned body on an `AnimatableBody3D`. Or a moving part's shape strays more than 5 mm or 0.5° from its part at one of 13 samples of a clip | The shapes' bounds are off the mesh's by more than 2 cm or 5 % of the largest side at rest. For a skinned body only its height counts |
| Clips | One is missing from the GLB or the FBX, moves nothing, or reports errors. The FBX can't be made or imported, or moves `Root` otherwise than the GLB by more than 2 cm | A part goes more than 2 cm below the ground. A clip lasts another time than in the GLB, or moves `Root` otherwise by more than 2 cm |
| The standard skeleton | A bone is missing, hangs from another parent, or rests more than 1° turned | With two or more such models, each plays the next one's clips: its lowest point is more than 3 cm, or 3 % of its height, from where its own version of the clip puts it, or a clip is missing |

It uses the program in `AUTOMODEL_GODOT`, or else `godot`, and needs version 4.7 or a later 4: before 4.3, Godot can't read an FBX by itself, and 4.7 is the oldest that the check was tried with. Without one it is `missing` before anything is measured, names the version it found, if any, and says what to install or set. The last report stays.

The engine keeps the last report of each pack in its [cache](../format-2/library.md#the-folder). A new check replaces it, and it goes with the cache or the pack. It isn't part of the pack or of a backup. `report` in the answer is its file:

```text
{ pack: Named, checkedAt, godot: the version of Godot, items: [Checked], skipped: [{ id, name, reason }] }
Checked { id, name, version: Version, status: pass|warn|fail, issues: [text], importErrors: [text],
  triangles?, materials?, size?: [x, y, z], lowest?, centre?: [x, z], onSide?: bool, budget?: { triangles, source }, pivot?, skeleton?,
  collision?: as in manifest.json, clips?: [{ name, loop: bool, seconds, move?, turn?, lowest?, fbx?: bool, rootTravel? }],
  shared?: { from: the model whose clips it played, clips: [{ name, lowest, groundDifference }] } }
```

Items are in the pack's order, and in `issues` failures come before warnings. Metres, degrees and seconds, Y up. What couldn't be measured is missing. `skipped` has the models that aren't ready or have no version.

`failed` counts the items with `fail`. `failing` has the first 12 of them, each with up to 3 `issues` and 2 `importErrors`. A model that isn't in the pack any more counts in neither.

## Store pictures

`pack pictures` makes the pictures that a page on itch.io needs, in one folder:

| File | Size | What |
| --- | --- | --- |
| `cover.png` | 630 × 500 | The release's scene from its own camera, as `scene capture` draws it |
| `grid.png` | 1,920 × 1,080 | Every model on one floor, in the pack's order |
| `spin.gif` | 630 × 500 | One turn around the scene in 4 seconds, for ever, of at most 3,000,000 bytes |
| `pieces/<folder>/<slug>.png` | 1,080 × 1,080 | Each model by itself. The path is that of its GLB in a release |
| `itch-images.json` | | `{"format":"automodel-itch-images","version":1,"pack":…,"cover":"cover.png","grid":"grid.png","spin":"spin.gif","pieces":[{"name","image"}]}` |

The models are those that a draft of a release would hold: every one with a version, ready or not, but for scene support. A licence isn't needed.

**The scene** is shown as in a release: a floor that shows the `grid` is `plain`. The turn starts on the camera's side and goes around its target, from 2.4 times as far away and 40 degrees up; `viewHeight` grows by the same factor, and depth of field stays on what it was on. It has 36 frames, drawn as a film is, not traced. All share one palette. If the GIF is too large, it gets 128 colours, then 64, then every other frame for twice as long, and `notes` says so. If that is still too large, the job has `failed`.

**The models** stand on a floor of `#566270` before a background of `#303943`, with traced light:

- `sun`: azimuth −38, elevation 60, `#fff5e6`, intensity 2.4, softness 1.5. `ambient`: `#dfe8f2` from above, `#5c6670` from below, intensity 1.2. A vignette of 0.45, nothing else of `post`.
- By itself, a model is scaled so that its longest side is 2.5 metres, with the middle of its base at the origin. The camera sees it from azimuth 35 (0 is the front, 90 the right) and elevation 22 with 33 degrees, and its box fills the picture but for a sixth.
- In the grid, the picture less 48 pixels on each side is cut into equal cells, in as many columns as make them largest, and a shorter last row is in the middle. One orthographic camera sees all from azimuth 35 and elevation 30, and each model is scaled to fill its cell but for a sixth.

**The folder.** `to` follows [the usual rule](README.md#files-it-writes), with a folder in place of a file. A folder that has `itch-images.json` in it is the one of an earlier run, and not one to put another in. It is a `conflict` without `overwrite`, and with it is replaced whole. A folder with anything else in it, such as a text for the page, is a `conflict` in any case.

**Nothing is written until all are done**, and then all at once: a job that was cancelled or failed leaves what was there. `total` of the job counts the cover, every model, the grid and the GIF, `done` those that are drawn, and `progress` names what comes now.

A pack without a scene is `not_found`. `bad_input` is a scene without a visible object, a pack without a model to show, and two models whose pictures would have the same path, naming both.
