---
name: voxel-art
description: Voxel models made of cubes on one grid, as in MagicaVoxel. Read it when the request says voxel, blocky or cube art, or when a .vox file must change.
---

# Voxel art

A voxel model is drawn, not sculpted: every cube is a pixel of a 3D sprite.

1. **One voxel size across the pack.** Pick it once, from the camera and the smallest detail that must read: 1/16 m suits
   props and chibi characters (16 to 32 voxels tall), 1/8 m buildings and ground seen from afar. Write it in the style and
   declare it on every model as `acceptance: { voxelSize: 0.0625 }`. Never scale a voxel model: a part at half the size
   looks like another game, and the checks fail it.
2. **Outline at that size.** Place the steps of a curve by hand where the automatic circle looks lumpy. A gap of one voxel
   between arm and body. What is thinner than a voxel doesn't exist, so exaggerate what identifies the thing.
3. **Few colours, in ramps.** 8 to 24 for a model. Each material gets a dark tone on bottom rows and under overhangs, a base and
   a light tone on top edges. Shading is part of the drawing: a mass of one colour looks unfinished.
4. **No smoothing.** No `.round`, no turned part, no blend. Cubes stay cubes.

No speckles: single voxels of another colour read as dirt. Put accents in rows and clusters, a rivet line, an eye.

```ts
import { voxels } from "flesh";

const [OAK, DARK, LIGHT, IRON] = ["#a86f3d", "#7a4a2a", "#c98f55", "#5a5f6b"];
const chest = voxels([14, 11, 10], (g) => {
  g.box([0, 0, 0], [14, 7, 10], OAK);
  g.box([0, 0, 0], [14, 1, 10], DARK); // a dark bottom row
  g.box([0, 7, 1], [14, 3, 8], OAK); // the lid, stepped in
  g.box([1, 10, 2], [12, 1, 6], LIGHT); // light catches the top
  g.box([0, 6, 0], [14, 1, 10], DARK); // the seam of the lid
  for (const x of [2, 11]) {
    g.box([x, 0, 0], [1, 7, 10], IRON);
    g.box([x, 7, 1], [1, 3, 8], IRON);
    g.box([x, 10, 2], [1, 1, 6], IRON);
  }
  g.box([6, 4, 9], [2, 3, 1], "#e8b84a");
  g.box([6, 5, 9], [2, 1, 1], "#3a2a1a");
});
export default { chest: chest.stand() };
```

Flesh's guide has the rest of the grid's words, under "Voxels".

- A part that moves, such as a lid or an arm, is a grid of its own. Parts of one rigid model belong in one grid.
- For a tile that must snap, keep whole cells: a grid of 16 × 16 is 1 m at 1/16.
- A family's drawing functions go in a module.
- Every build saves a MagicaVoxel `.vox` beside its GLB, and releases ship it.
- An imported `.vox` is a finished file: change it as `guide { topic: "flesh" }` says. To redraw it, print its places
  and colours with `model_query` and draw them new.

**Judge it** at the game's size: the outline reads, light comes from above in the whole pack, what should be symmetric is, no
stray voxel, nothing hangs on by a corner. Many small colour patches are what costs triangles.
