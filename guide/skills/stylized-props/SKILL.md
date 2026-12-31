---
name: stylized-props
description: Props, furniture, weapons and buildings that look designed, in a smooth polished style or a faceted low-poly one. Read it before building any stylized object.
---

# Stylized props

Choose one of two finishes for the whole pack and stay with it:

- **Polished**, like a big platformer or an animated film: chunky forms, every edge rounded, no facet on an outline, stacked
  rims that each catch a light. A small collectible takes 1,000 to 5,000 triangles, a hero prop 4,000 to 15,000.
- **Low poly**: a few broad flat planes, clean colour, no small bevels. 100 to 1,000 triangles.

## Design it first

Polish can't rescue a dull design. A key that looks like the first result of an image search stays a stock key however
smooth it is.

- **Exaggerate what identifies it** by a third to a half: the key's bow far larger than its shaft, the chest's lid tall and
  domed, the mushroom's stem swollen at the foot.
- **Contrast shapes**: a round mass against a small crisp one, a thick body against a thin rim, straight bands across curved boards.
- **One signature detail** makes it this game's thing: a star on the lock, a scalloped rim, a heart-shaped bow. One, not five.
- **Big, middle, small.** A few large forms, some middle ones, and a few small details where the eye should land. Leave quiet space
  around them.
- **Thicker than real.** Thin legs, handles and lids look fragile when they are small on screen.
- Colours far apart in value, so that it still reads in grey. One material carries the strongest colour.

## A polished one

```ts
import { box, finish, join, plate, ring, star } from "flesh";

const [WOOD, GOLD] = ["#8f4f2a", "#ffc356"];
const body = box(0.9, 0.42, 0.6).round(0.05, 3).stand().color(WOOD).wood("brushed");
/** Half a round, `radius` deep and a little flattened, lying along x. */
const arch = (radius: number, wide: number) => {
  const outline = Array.from({ length: 25 }, (_, k): [number, number] => {
    const angle = (k / 24) * Math.PI;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius * 0.85];
  });
  return plate(outline, wide).turn("y", 90);
};
const lid = arch(0.3, 0.9).round(0.04, 3).up(0.43).color(WOOD).wood("brushed");
const strap = join(
  arch(0.325, 0.11).round(0.018, 2).up(0.43),
  box(0.11, 0.4, 0.65).round(0.018).stand().up(0.02),
);
const bands = strap.right(0.28).mirror().color(GOLD).metal(0.3);
const rim = box(0.95, 0.06, 0.65).round(0.025, 3).up(0.42).color("#b8752f").metal(0.35);
const lock = join(box(0.22, 0.24, 0.05).round(0.022, 3), ring(0.075, 0.02).tilt(90).front(0.026));
const gem = star(5, 0.06, 0.034, 0.03).round(0.006).at(0, 0.4, 0.365).color("#ff5a7a").glaze(0.15);
export default finish(
  { body, lid, bands, rim, lock: lock.at(0, 0.4, 0.335).color(GOLD).metal(0.25), gem },
  0.15,
);
```

- Round by 5 to 15% of a part's thinnest side: 6 to 9 mm on a 6 cm plank. With `.round(r, 3)` the outline stays smooth up close.
- 32 to 64 sides around a hero's cylinder, 16 to 24 around a peg.
- Layer rims: a lip around a plate, a bead where shaft meets bow, a panel set into a frame. That sparkle is half the look.
- Real gold is `#ffc356` with `.metal(0.25)`, steel `#c8ccd2` with `.metal(0.4)`. Paler gold turns beige, darker turns copper.
- Bold grain. `.wood("brushed")` reads from a distance where fine real grain vanishes and leaves plastic.
- Low wear, 0 to 0.2: these things are clean.

## A low-poly one

```ts
import { cone, join, mix, paint, rock, rod } from "flesh";

const trunk = rod(0.5, 0.09, 6).taper(0.8).stand().color("#7b5236");
const tier = (k: number) =>
  cone(0.62 - k * 0.15, 0.75, 0, 7)
    .stand()
    .spin(k * 25)
    .up(0.4 + k * 0.42);
const crown = join(tier(0), tier(1), tier(2)).color("#3f7f57");
const stone = rock(0.4, 2)
  .move(([x, y, z]) => [x * 1.3, Math.max(y * 0.8, -0.18), z])
  .flat()
  .stand()
  .right(1.6)
  .color("#8f949c");
/** Cooler toward the ground and paler toward the sky, over the whole model. */
const shaded = paint(
  { pine: { trunk, crown }, stone },
  ([, y], here) => {
    const dark = mix(here.color, "#1d2f4a", 0.35 * Math.max(0, 1 - y / 2));
    return mix(dark, "#fff1c4", 0.22 * Math.max(0, y / 2 - 0.4));
  },
  256,
);
export default shaded;
```

- Put points where the outline changes, and nowhere else. 6 to 12 sides on what is round, more on a wheel the player stands next to.
- One ramp of light over the **whole** model, as here. A ramp per part starts again at each joint, and trim looks striped.
- `.flat()` for facets that are meant. Don't scatter them: random dents are not design.
- Flat colour, no `finish`. What only changes colour is paint; what changes the outline, opens a hole or casts a shadow is shape.
- Colours from the pack: `import { palette } from "pack"`, then `.color(palette.Oak)`.
- `read_asset_study` shows a cart, a chair and a tree of this kind with their triangles.

## Whole things, not fronts

- Build it as it is made: boards and posts, hoops around a barrel, a hinge with its pin. It then looks right from behind too.
- Take sizes that meet from one number. A post from `low` to `high` is `high - low` tall.
- Cloth needs a thin edge, something that holds it up, and a sag. A thick striped box is a slab.
- Armour, a shield or a fender needn't follow the body. Bring it close where it is mounted and let it stand off elsewhere.
- Changing a group, such as the features of a face, scale the sizes **and** the distances about one centre.

## Judge it

Any facet on an outline that should be smooth, or a hard edge without a light on it. Parts that only touch. Neighbours of the same
value. A back nobody thought of. Then stand it beside its family in a scene: a different edge softness shows at once.
