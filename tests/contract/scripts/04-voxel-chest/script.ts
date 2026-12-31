// Cubes on one grid, and a lid that is a grid of its own.
import { moving, voxels } from "flesh";

const [OAK, DARK, LIGHT, IRON] = ["#a86f3d", "#7a4a2a", "#c98f55", "#5a5f6b"] as const;
const chest = voxels([14, 7, 10], (g) => {
  g.box([0, 0, 0], [14, 7, 10], OAK);
  g.box([0, 0, 0], [14, 1, 10], DARK);
  g.box([1, 1, 1], [12, 6, 8], null);
  for (const x of [2, 11]) g.box([x, 0, 9], [1, 7, 1], IRON);
}).stand();
const lid = voxels([14, 4, 10], (g) => {
  g.box([0, 0, 0], [14, 1, 10], DARK);
  g.box([0, 1, 1], [14, 2, 8], OAK);
  g.box([1, 3, 2], [12, 1, 6], LIGHT);
  g.box([6, 0, 9], [2, 2, 1], "#e8b84a");
})
  .stand()
  .up(chest.size[1]);

const [, high] = chest.size;
export default moving(
  { Chest: chest, Lid: lid.pivot(0, high, -chest.size[2] / 2) },
  { clips: { open: { Lid: { 0: {}, 0.5: { turn: [-100, 0, 0] }, 0.65: { turn: [-92, 0, 0] } } } } },
);
