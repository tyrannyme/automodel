# Scenes and releases: models together, the release ZIP, exports and backups

## Scenes

Put the models in a scene as soon as there are a few: a picture of them
together shows sizes, colours and styles that don't match.

- `scene_arrange { add: [{"model":"Crate","position":[0,0,0]},{"model":"Shelf","position":[1.5,0,0]}] }`
  places models in the pack's first scene, which it makes if there is none, as many as you like at once. It also moves, groups, aligns and lights them, and
  adds ground and water. Scenes are Y up, in metres, as scripts are, with rotations in degrees.
  To lay a scene out anew, send `clear: true` with the new `add`; its light and ground stay.
- `scene_ground` stands things on what is below them, and `scene_camera { frame: "all" }`
  puts everything in view.
- `scene_shot { name: "Gate", width: 1920, height: 1080 }` saves a camera with its
  picture size under a name, beside the scene's own camera. With `position`, `target` or a `frame` it
  saves that view, and `pack_remove { shots: [{ scene, shot }] }` takes it away. A release's scene JSON lists them.
- `scene_capture` takes the picture and saves it in the pack, and in a file with `to`. It also
  traces the light, which the quick looks of the other calls leave out. With `shot: "Gate"` it looks
  through that one. `guide { topic: "flesh" }` says how a shot becomes the view every build is shown in.
- `film` in a shot makes it a short film of up to 1920 × 1080, for a store page or a post:
  `scene_shot { name: "Turn", film: { seconds: 4, loop: true, orbit: 360 } }`.
  Instead of `orbit`, `cameraKeys: [{"at":0,"position":[…],"target":[…]},…]` move the camera, at seconds
  into the film. `objects: [{"object":"…","clip":"fly","path":[[-9,3,0],[9,3,0]],"turn":true}]` play a
  clip, move one object along a path, or both: `closed` joins the path's ends, `turn` points the
  model's front along it, and `model` in place of `object` plays the clip on every copy. You get eight frames to judge, and for a loop the
  `seam`: how much of the picture jumps where it starts again, effects included, and why. With `fades`
  its effects or particles don't loop in step and fade into the start instead. Then
  `scene_capture { shot: "Turn", format: "webm" }` saves the file in the pack and says where.
- `scene_create` makes more scenes, or copies one with `from`.

Automodel draws scenes, clips and the release's pictures itself, on the graphics card and without a
window; nobody has to open the app. On a computer that can't, those calls fail with `renderer_unavailable`
and say what is missing; building, reviewing and exporting models that don't move work without it.

## The release

`pack_check` says what blocks a release, each with what fixes it: models that aren't ready, a
missing licence, no release scene. Work through it, then check again. It also shows what the ZIP
will hold, so look before you build: the licence, which scene goes with it, and the shape each
model collides as in Godot. Warnings don't block a release.

`pack_check { godot: true }` loads every finished model in a headless Godot and measures it
there: its size, where it stands, its materials, its collision shape and its clips. Run it before a
release whenever `doctor` finds Godot, instead of writing a test of your own. `godot.failing` names
what came out different, and why. Later checks show that result again, and `changedSince` says how
many models have changed since.

- `pack_edit` sets the `license`, the `releaseScene`, and `releaseNotes`, your own text at the top
  of the README. `CC0-1.0`, `CC-BY-4.0` and `CC-BY-SA-4.0` ship with their full text; give the
  whole text of any other licence, as its name alone is refused.
- `model_edit { edits: [{ models: ["Moss"], collision: "none" }] }` changes a shape that doesn't fit, such as none for a
  decal, or `box`, `convex` or `trimesh`.
- A model used only as scenery doesn't ship: give it `role: "scene-support"` with `model_edit`.
- `pack_release` writes each deliverable as GLB and FBX with a preview. An imported GLB that is ready can ship as it is. The ZIP also
  includes the licence and the release scene with a picture of it. `wip: true` makes a draft
  of an unfinished pack; without a licence it has no `LICENSE.txt`, and `notes` says so. An existing ZIP is replaced only with `overwrite: true`.

`pack_pictures { to: "store/" }` makes what a store page needs: a cover and a turning GIF of the release
scene, a grid of all models, and a picture of each. Set the scene's own camera first, as the cover is
seen from there. It also works before the pack is ready.

Each piece in `manifest.json` lists its drawn `triangles`, number of `materials` and
final mesh node names in `parts`. Use those names for lookups in the released GLB.
Even a model with just **one mesh** can ship with a new part name. Compare the
part name with the **lowercase file stem**. If they match,
Automodel adds `_part` to the part so Godot keeps the root name. For example, the model
`Crate` ships as `crate.glb`. Its root is `crate`, so look up its mesh named `crate`
as `crate_part` (or `crate_part2` if taken). The saved version keeps the original name.

## Files

- `model_export` writes models as GLB, FBX or VOX to a folder. `Market stall` becomes
  `market-stall.glb`: lower case with hyphens, the same names the release has. Only Latin letters
  and digits stay, so a name in another script exports as `model.glb`, and the release check flags
  it: planning returns that name as `exportsAs`. Give the model a Latin name, or export it alone to
  a file you name in `to`.
- An FBX carries shapes, names, clips and each material's colour, transparency, glow and normal map.
  It has no place for roughness and metal maps, and `leftOut` names the materials that had them.
  Use the GLB where you can.
- Unreal reads only the first clip of an FBX: `model_export { models, to, format: "fbx", for: "unreal" }` writes a file per
  clip, `market-stall-open.fbx`, with vertex colours as Unreal reads them. A model without clips stays one file.
- `model_import` brings in GLB, FBX and VOX files.
- `pack_backup` saves a whole pack with every version in one file, which can be many times the size
  of a release. `pack_restore` adds it as a new pack next to the ones there are.
