# Kits: pieces that snap together, with a grid, pivots, clean joints, hinges, a test build and ground tiles

## The grid and the pivot

- Choose the cell first, such as 2 m wide and 2.4 m tall, and write it in the pack's style. Every
  piece spans whole cells along each axis that tiles; trim, sills and frames stay inside them.
  With a `grid` in `acceptance` a build fails where a piece is more than 2 mm off whole cells, so a
  seam that shows is a groove or a rounded edge in the piece, not a gap between two.
- Put the pivot where the grid lines cross, at the same place on all pieces of a kind: a wall starts
  at one end, on its centre line (x from 0 to 2, y around 0); a floor, which turns in place, has it
  in the middle. Quarter turns then land on the grid again.
- Declare both, so the checks measure every build:
  `acceptance: { grid: { x: 2, z: 2.4 }, pivot: { x: "min", y: "center", reason: "Starts at a grid point" } }`.
  Leave an axis out of `grid` if the piece must overhang there.

## Joints

Two faces in the same place flicker in an engine, and come out black in some renderers, even where
one colour meets another in the dark between two pieces.

- Leave out the faces a joint always hides: the ends of a wall, the top of a drum another stands on.
- Where a piece can also stand at the edge of a build, cover its open end with another piece. A post
  a little wider and taller than the wall hides every corner, so no two walls have to cross there.
- Where a face must stay, let the pieces differ by a visible step, 5 mm or more, or let a rim or
  collar of one reach over the other. Never leave them in one plane.

## Parts that code turns

A door, lid or roof that opens is an object of its own whose origin lies on the hinge line. Move the
mesh, not only the object: the part turns about its origin. Parent it to the piece, name it for what
it does, such as `DoorHinge`, and ask for it in `acceptance.requiredParts`.

It arrives in the engine as a node of that name, with clips or without: turn the node, and say in
the brief which way and how far. In a script that is a part of its own with a `.pivot` on the hinge.

## Named spots

`socket([0, 2.4, 0])` in the export is a place with a name and no shape, for what a scene or a game
puts there: `export default { post, socket_light: socket([0, 2.4, 0]) }`. `socket(place, out)` says
which way its front looks. The thing that goes there arrives with its origin on the spot and its
axes along the spot's.

In a scene, `{"modelId":"Lamp","attach":{"to":"<post object ID>","spot":"socket_light"}}` hangs the
lamp there. With `"with":"socket_base"`, a spot of the lamp meets it instead of the lamp's origin.

Ground tiles can't be made with Flesh yet.

## The test build

`prepare_release { godot: true }` loads the pieces in Godot, if you have it, and measures each one's
size, pivot and collision there.

The checks see one model at a time, so a flaw between two pieces passes them all. Build one more
model from the same functions, put together as a game would: now the checks look for flickering
faces and gaps at every joint, and the render shows whether the seams are clean.

- Include every kind of joint once: in line, round a corner, stacked, and the open edge.
- It doesn't ship: `edit_model { modelId, role: "scene-support" }`.
- Rebuild it with the pieces after each change to the module: `build_models { module: "hut_kit" }`.
- Then place the finished pieces in a scene with `arrange_playground`, whose `arrays` repeat a piece
  at the grid's spacing: that proves the pivots as well. Scenes are
  Y-up, as scripts are.
