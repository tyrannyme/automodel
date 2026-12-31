---
name: characters
description: People and creatures with a face, hair, clothes and expressions, stylized or lifelike. Read it before modelling any character; character-animation makes it move.
---

# Characters

A character is judged by its face and hair first, then by its outline and clothes. Flesh's guide has the words, under "Figures worth
looking at", and `guide { topic: "gardener" }` is a whole figure. Read both first. For a grown, lifelike person use `human`.

## Work in this order

1. **Measure in heads.** Total height, shoulder width, waist, legs, how far the hair comes down, size of hands and shoes. A chibi is three heads
   tall, a cartoon adult 4 to 6, a real one 7.5. Keep the drawing's proportions even when they look extreme: they are the character.
2. **Bones and body**: `person(tall, { heads })`, standing with arms straight out. Everything is built around its joints.
3. **Rough masses** of head, hair and clothes, reviewed with `mode: "blockout"`.
4. **Face, then hair, then clothes, then small things.** Compare front with front and side with side after each, and fix the largest
   difference first.

## The body

- Trunk and arms in one `blend`, trousers with one seat between two legs. Two tubes under a box leave shelves at the hips.
- Clothes hide the body, so don't model what they cover. A hem ends lower than the top of the leg.
- Hands come from `hand(…)`, posed around what they hold. Look at the far side of the grip as well.
- What is stiff follows one bone: a shoe, a hat, a badge. A sleeve or a robe names all it bends with.
- Try the longest stride and the highest arm before you add detail. A coat that a thigh comes through needs another cut, not another walk.

## The face

Large, simple and one feeling. Eyes carry it: each about a fifth of the face wide, as tall as wide or taller, on or a little
below the middle of the head. For a face that is drawn, as in anime and many cartoons, draw each eye from shapes seen from the front and let
`expression` lay it on. It can then blink and talk.

```ts
import { ball, expression, hair, join, moving, tube } from "flesh";

const [SKIN, INK] = ["#f3c9a8", "#2a1d24"];
/** A ball that narrows to a small, soft chin. */
const head = ball(0.2, 40)
  .scale(1, 0.96, 0.95)
  .move(([x, y, z]) => {
    const low = Math.max(0, -y / 0.19) ** 1.6;
    return [x * (1 - 0.42 * low), y, z * (1 - 0.3 * low) + 0.035 * low];
  })
  .color(SKIN)
  .skin()
  .up(1);

/** One flat oval of a drawing, `z` in front of the last. */
const oval = (wide: number, tall: number, color: string, z: number) =>
  ball(1, 24).scale(wide, tall, 0.001).front(z).color(color);
const lash = tube(
  [
    [-0.036, 0.022, 0.008],
    [-0.018, 0.043, 0.008],
    [0.008, 0.047, 0.008],
    [0.032, 0.034, 0.008],
    [0.046, 0.026, 0.008],
  ],
  [0.003, 0.006, 0.007, 0.006, 0.001],
  8,
  { smooth: 3 },
).color(INK);
const eye = join(
  oval(0.036, 0.046, "#fbfafa", 0),
  oval(0.029, 0.04, "#7a4a9a", 0.002),
  oval(0.016, 0.024, "#1d1020", 0.004),
  oval(0.009, 0.011, "#ffffff", 0.006).at(0.011, 0.018, 0), // one large light above
  oval(0.004, 0.004, "#ffffff", 0.006).at(-0.01, -0.017, 0), // and a small one opposite
  lash,
);
const eyes = expression(head, "blink", {
  image: eye,
  at: [0.078, 0.985],
  size: [0.085, 0.1],
}).mirror();
const mouth = expression(head, "aa", {
  image: oval(0.03, 0.03, "#8a3040", 0),
  at: [0, 0.885],
  size: [0.05, 0.045],
  opens: true,
  bend: 0.008,
  out: 0.003,
});
const hairs = hair(head, {
  style: "bob",
  bangs: true,
  brow: 1.05,
  color: ["#5b3f7a", "#8a68ae"],
}).skin();
export default moving(
  { head, eyes, mouth, hairs },
  {
    clips: {
      talk: {
        loop: true,
        mood: { 0: {}, 0.2: { aa: 1 }, 0.4: { aa: 0.2 }, 0.6: { aa: 0.8, blink: 1 }, 0.8: {} },
      },
    },
  },
);
```

- On a body, add `.follow("Head")` to head, eyes, mouth and hair.
- The lash line hugs the top of the eye, highest over the iris, with a flick past the outer corner. Floating above, it is an angry
  brow; across the iris, a sleepy lid; steep toward the nose, a frown.
- Bangs end at the top of the eyes. The iris and the lash stay in full view.
- Round eyes that turn are `eye(…)`, big and low, with a `lid`, and brows thick in the middle.
- Look with `view: "portrait"`. A small or high-set face is the commonest fault.

**Expressions.** Name them as other tools do: `blink`, `blink_l`, `blink_r`; `happy`, `angry`, `sad`, `surprised`, `relaxed`; and for speech
`aa`, `ih`, `ou`, `ee`, `oh`. A small figure needs `blink` and `aa`, a hero more. Drawn features each get an `expression`. A modelled
jaw or cheek gets `head.morph("happy", …)`, a few hundredths of the head and no more, or the skin creases. Don't bend skin that wears a painted eye: the lash line
tears. A blink shuts in 0.1 s, opens in 0.15, and never comes on a regular beat. `view: "expressions"` shows each one at full strength.

## Hair

Masses, not strands. Thin strands look like noodles, round ones like sausages. `hair(head, …)` lays overlapping locks and hides the scalp;
tune its `bangs`, `length`, `volume` and `parting`, then add the one or two locks that make this person with `lock`. Long hair
falls close to the back, not out like a cape. White hair needs a cool grey in its shade. Look from above and behind too.

## Clothes and small things

- Fitted tops follow the body a little outside it. A collar is a short band, a seam a thin `tube`.
- Skirts, capes and robes: one hollow `tube` with `folds` that deepen toward the hem.
- Boots: a chunky sole of its own, a round toe wider than the ankle, a shaft that follows the leg.
- Black cloth is very dark grey, or it is a hole in the picture.
- Glasses stand a little in front of the face and are often wider than the eyes. Bend each arm to its ear.
- Animal ears sit on the upper sides of the head, with an inner colour set in.
- A pack's figures differ in age, build, posture and one odd prop, not only in colour.

## Before you call it done

Front, side and back beside the drawing. Then the usual faults: eyes too small or hidden by hair, lash lines above the eyes, scalp showing, hair like a cape,
stick limbs, a neck short of its collar, a hand loose in a sleeve (`view: "contacts"` finds both), floating glasses.
