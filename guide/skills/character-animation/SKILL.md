---
name: character-animation
description: Clips that read and feel right, from walks, attacks and falls to animals, machines and imported rigs, with a moveset every figure of a pack shares. Read it before making any clip.
---

# Clips

Flesh's guide says how to write a clip, under "Moving". This says what to put in it, and gives you a set that works.

## Which kind of movement

- **Stiff parts**: machines, toys, a bat's wings, a slime. A part turns about its `.pivot`, and what hangs on it says
  `.follow("body")`. Let parts overlap at a joint, so that no gap opens. A mill:

```ts
import { box, cone, finish, join, lathe, moving, rod } from "flesh";

const [HIGH, AHEAD] = [1.72, 0.72]; // where the sails turn
const tower = lathe(
  [
    [0, 0],
    [0.55, 0],
    [0.4, 1.5],
    [0.43, 1.52],
    [0.43, 1.6],
    [0, 1.6],
  ],
  20,
)
  .color("#e3d6bd")
  .stone();
const cap = cone(0.5, 0.45, 0.04, 20).stand().up(1.58).color("#a3472f").wood();
const axle = rod(0.5, 0.045).turn("x", 90).at(0, HIGH, 0.52).color("#5b4030").wood();
const sail = join(box(0.05, 1.1, 0.04).up(0.55), box(0.24, 0.85, 0.012).at(0.13, 0.65, 0.012)).turn(
  "y",
  14,
);
const cross = join(...[0, 1, 2, 3].map((k) => sail.turn("z", k * 90 + 20)));
const sails = cross.at(0, HIGH, AHEAD).color("#c9a877").wood().pivot(0, HIGH, AHEAD);
export default moving(finish({ tower, cap, axle, sails }, 0.3), {
  clips: { turn: { loop: true, ease: false, sails: { 0: {}, 4: { turn: [0, 0, -360] } } } },
});
```

- **Two legs and two arms**: always the bones of `person(…)`, never your own. Engines know them, and every figure of the pack can
  play every other's clips. Declare `acceptance: { skeleton: "humanoid" }`.
- **Any other body**: one skin and bones of your own, few: a biped bird 8 to 12, a cat 16 to 20, a tentacle 4 to 8 of equal length.

## One moveset for the pack

`guide { topic: "character-animation", file: "moveset.ts" }` prints a module with `idle`, `walk`, `punch`, `hit` and `die`, worked out from
each figure's own legs, so one text fits a tall adult and a chibi. Over MCP it is `guide { topic: "character-animation", file: "moveset.ts" }`.
Save it with `module_save` as `moveset`, and end each figure's script with it:

`export default moving(parts, { bones, clips: moves(bones, { thick: 0.12 }) });`

`thick` is from the hips' joint to the back of the body: without it, whoever falls sinks into the ground. For a chibi of three heads
add `{ stride: 0.7, seconds: 0.7, swing: 40, nod: 25 }`. `figure.ts`, beside it, is a plain figure to try clips on. Add what the brief
asks for in the same module, begun and ended in the idle's pose. A figure that needs another walk gets `walk_heavy`, not a private
change to `walk`.

`fox.ts`, beside them, is a four-legged animal in one skin with a walk of four beats: hind, fore, hind, fore, a quarter apart, each
paw down for 0.65 of the cycle, the back swaying against the chest and the tail coming late.

## Plan a clip

Write its name, whether it loops, its length, and two to four key poses with their times. Set the extremes first, then the pose between them
that makes the path a curve, then the delays. Look at each key pose as a black shape from the side: limbs clear of the body, one line
through the spine, left and right not twins.

| What                 | In numbers                                                                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Gather before a move | The other way first, a tenth to a third of the move. Enemies 0.3 to 0.6 s, so players can react; players' own moves none      |
| Impact               | The fastest step is the last before contact. Reach it in 0.05 to 0.1 s, then stop hard; recovery takes longer than the blow   |
| Follow               | Hips, then chest, shoulder, arm, hand, each 0.04 to 0.08 s later. Tails and hair 0.1 s, past the mark by a tenth, then settle |
| Squash               | Hips down 10 to 25% of leg length, knees 50 to 80°. Stretch with legs straight and arms up. Bones don't scale                 |
| Weight               | Light things change in 0.1 s, heavy ones in 0.3 to 0.6                                                                        |
| Size                 | Push angles 1.5 to 2 times past real. Under 5° or 1 cm nothing shows in a game                                                |
| Rest                 | Nothing stops dead: 1 to 3° of breathing in a held pose                                                                       |

## Walks and runs

- Four poses for each step: contact, down (lowest, the knee takes the weight), passing, up (highest). The body bobs twice a cycle and
  shifts 2 to 4% of its height over the standing foot.
- Arms swing against their legs, and the chest turns against the hips.
- One step takes 0.5 s in a natural walk, 0.33 in a cartoon one, 0.25 in a run, 0.8 for the tired.
- A walk keeps each foot down for 55 to 65% of the cycle, a run 30 to 40%, with both feet in the air between. A run leans 10 to 20°,
  with elbows bent 70 to 90°.
- **Solve the legs from the feet**, with `reach`. Say where each foot is, let the hips come down until both legs can reach, and it
  stands still on the ground. A foot that is down goes back evenly.
- Clips stay in place and the game moves the figure. Declare `speed` in the clip, from how far the foot travels while it is down.
- Begin walk and run both with the left foot landing, so that a game can blend them.
- **Chibi**: quicker, wider, bouncier. An adult's numbers look like a jog on it. Keep the big head within 15° of the chest, and let it
  bob late instead.

## Attacks, hits and falls

- **Attack**: the hips lead, the arm follows, and the far foot stays planted. The whole body goes into it; an arm alone looks like a wave.
- **Hit**: recoil in the first 0.1 s, the head late, then a slow return. 0.3 to 0.5 s.
- **Fall**: knees give, the hips land first, then the back, then the head, with a small bounce. It ends lying **on** the ground: 1 to 1.5 s.
- What the player starts must show in the first frame. Say in the brief from which moment the game may cut a clip short.
- One-shot clips begin and end near the idle, so that a blend passes through nothing odd.

## An imported rig

Read it first with `model_query`: `import model, { bones, clips } from "model"; console.log(bones, clips)`. Then
`model_refine` with `code` adds a clip to its own bones by name and keeps the rest:

```ts
import model from "model";
import { moving } from "flesh";

const up = { turn: [0, 0, -50] } as const;
export default moving(model, {
  clips: {
    greet: {
      RightUpperArm: { 0: {}, 0.3: up, 1.2: up, 1.5: {} },
      RightLowerArm: {
        0.3: {},
        0.5: { turn: [0, 0, -40] },
        0.75: { turn: [0, 0, 10] },
        1: { turn: [0, 0, -40] },
        1.2: {},
      },
    },
  },
});
```

- Turns are about the model's axes from its rest pose, whatever way the rig's own bones point. From a T-pose, a left arm goes down
  with `turn: [0, 0, -75]` and a right one with `[0, 0, 75]`; swing it forward after that with −x.
- Mixamo's names are `mixamorig:LeftArm`, `mixamorig:LeftForeArm`, `mixamorig:LeftUpLeg`, `mixamorig:LeftLeg`. Its fingers bend too: give them a fist or a
  relaxed curl, or they stay flat like a doll's.
- To give a standing figure the pack's own clips instead, make its bones anew. This drops the old rig and its clips:

```ts
import model from "model";
import { moving, person } from "flesh";
import { moves } from "moveset";

const bones = person(model); // measured from the body
export default moving(model, { bones, clips: moves(bones) });
```

Hair, ears or a tail without bones of their own follow whatever is near, sometimes a thigh. Look at them in the widest stride.

## Look at it

`model_play` plays all clips and shows a row of moments for each, from the front corner and the side, with how far parts went, the lowest point and
the loop's seam. A model that moves can't become ready before. Then `model_inspect { model, clip, seconds, view: "left" }` for one moment.

1. Would someone who doesn't know its name say what happens?
2. Feet: flat on the ground, not through it, and still while they carry weight.
3. The far side: an arm through a coat, a thigh through a skirt at the longest stride.
4. The loop at full speed, twice. A hitch at the seam, or two sides doing the same thing at the same time?
