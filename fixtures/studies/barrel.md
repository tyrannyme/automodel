# Barrel: one profiled shell, color where it only changes color

A small prop built in Automodel in two versions, as a model for minimal props. Measured export: 196 triangles, 380 glTF position
entries, one palette material. Bounds 0.88 × 0.92 × 1.30 m, standing on Z=0.

Recognition comes from the bulged profile and two dark hoops. Both live in one
closed shell: six radius rings around ten sides, then a ring either side of
each hoop so its band has its own faces. The hoops are palette faces, not extra
objects, because at game distance they only change color, not contour. There
are no staves, nails or lid planks; the Oak ramp and flat facets carry the wood.

The first version read as a barrel but the hoops were blurred into wide gray
zones. The one refinement added two narrow rings per hoop and reassigned only
those faces. It did not rebuild the design or add detail elsewhere.

The same prop as a script, with the profile as `[radius, height]` pairs:

```ts
import { lathe } from "flesh";
import { palette } from "pack";

const { Oak, Iron } = palette;
// [radius, height]: the bulge, with a ring just above and below each hoop.
const rings: [number, number][] = [
  [0.34, 0],
  [0.39, 0.1],
  [0.405, 0.17],
  [0.415, 0.23],
  [0.43, 0.3],
  [0.46, 0.72],
  [0.435, 0.97],
  [0.425, 1.03],
  [0.415, 1.1],
  [0.35, 1.3],
];
const hoop = (low: number) => low === 0.17 || low === 0.97;
const colours = rings.slice(1).map((_, k) => (hoop(rings[k][1]) ? Iron : Oak));
export default {
  "Market Barrel": lathe([[0, 0], ...rings, [0, 1.3]], 10, [Oak, ...colours, Oak]).flat(),
};
```

The same approach suits other turned or round props: buckets, pots, posts,
lantern bodies. Write their profile as rings, spend rings where the outline or a
color band changes, and keep the side count low enough that the facets read as
intended. Use the pack's own palette names, which may differ from Oak and Iron.
