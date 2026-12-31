---
name: ps1-style
description: The PlayStation 1 look, with coarse shapes and small hard-pixel textures full of painted detail. Read it when the request names PS1, PSX, retro 3D or that era's horror.
---

# PS1 style

It is a texture style before it is a triangle count. Low poly in flat colours reads as something else. The eye knows it by:

1. **Small, hard pixels.** 64 or 128 for a prop, 256 at most, every pixel sharp and the same size on parts that meet.
2. **Detail painted, not modelled.** Seams, rivets, buttons, stains and folds are in the picture. A pump is a box.
3. **Few colours**, stepped and not faded.
4. **Coarse shapes.** 6 to 8 sides, no bevels. Props 50 to 400 triangles, a hero prop 800, a character 300 to 1,000.
5. **Hard holes.** Grilles, fences and lace are cards with clear pixels.
6. **Light painted in**: dark under overhangs and toward the floor. No shine.

`psx({ … }, { size: 128, wear: 0.7 })` in place of `finish` does the picture. You choose the shapes, the materials and the marks.

```ts
import { box, drum, psx, text, tube } from "flesh";

const body = box(0.5, 1.1, 0.34)
  .stand()
  .up(0.08)
  .color("#7a8468")
  .metal()
  .paint(([x, y, z]) => {
    if (y > 1.02) return "#a33226"; // a band around the top
    return z > 0.16 && Math.abs(x) < 0.19 && Math.abs(y - 0.85) < 0.1 ? "#15160f" : undefined; // the display
  }, 256);
const base = box(0.6, 0.08, 0.44).stand().color("#77746c").stone();
const head = drum(0.19, 0.1, 8).tilt(90).at(0, 1.35, 0).color("#e6dfc8").glow("#e6dfc8", 0.6);
const price = text("1.09", 0.11, 0.004, { steps: 1 })
  .at(0, 0.85, 0.172)
  .color("#d83a2a")
  .glow("#d83a2a");
const hose = tube(
  [
    [0.25, 0.8, 0.05],
    [0.4, 0.4, 0.1],
    [0.37, 0.25, 0.12],
    [0.3, 0.7, 0.14],
  ],
  0.018,
  5,
  { smooth: 2 },
);
export default psx(
  { body, base, head, price, hose: hose.color("#1d1d1c") },
  { size: 128, wear: 0.7 },
);
```

- **Writing** is shape: `text(…, { steps: 1 })` a few millimetres off the panel. In a picture of 128 pixels painted letters
  can't be read. Few words, real ones, large.
- **What each part is made of** guides the brush. Say `.metal()`, `.stone()`, `.cloth()` before `psx`.
- **Age** sells horror: grime low and in corners, rust, faded paint. Keep it readable, dark and dull with one or two strong
  colours, such as a red display or a sick green.
- **All parts share the picture.** A model of many parts needs 256, or each part gets a smear.
- **Characters.** Spend triangles on the profile, the mass of hair and the bend of an elbow, and a point ring at each
  joint. A distant face needs 32 pixels across, one that talks over a counter 128 or more: keep lids, mouth corners and hairline
  apart, and give cloth, skin and hair different marks.
- Wobbling points, warped textures, fog and low resolution are the game's shader. Don't fake them in the model.

**Judge it** in the thumbnail: outline and main painted shapes must read as at 320 × 240. Smooth gradients, bevels, shine or plain
untextured colour mean it has failed.
