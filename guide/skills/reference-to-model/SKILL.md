---
name: reference-to-model
description: Match a picture, a concept or a model sheet, by measuring it and by painting a sheet onto the model. Read it when a model must look like a reference image.
---

# From a reference to a model

A front that convinces says nothing about the back, the depth or the size.

## Read the picture

Open it with `reference_show`, and write into the brief:

- the few features of the outline that make it recognisable;
- the main ratios: handle to body, the opening's width, wheel to wheel, in heads for a figure;
- how it was seen: from a corner things shorten, so don't measure a perspective picture as a plan;
- what each look is made of. A soft painted face on a round head is not a set of eye and mouth parts;
- what you can't see and must decide: back, depth, scale. When views disagree, choose one to follow and say so.

## Build and compare

Large masses, thickness and openings first. Look from the angle nearest to the reference, name the largest difference in
words that can be acted on, "the opening is too narrow for the body", fix it, and look again **from the same
view**. Bevels and texture come after the ratios are right.

Don't paint a photo's light onto a model that the game will light.

## Painted low poly, from a sheet

A silhouette of a few hundred triangles that wears its drawing. The sheet decides everything: front, side and back at
one scale, on a plain ground, feet and heads on the same lines, arms off the body, no perspective, no shadows on the
ground. Ask an image model or the user for exactly that. Check that the three views agree before you build.

Give the sheet in `references` of the build. `sheet` cuts it into views and measures them:

```ts
import { box, paint, sheet } from "flesh";
import { references } from "pack";

const [drawing] = Object.values(references);
const plan = sheet(drawing.png, 0.3); // the thing is 0.3 m tall
const [left, right] = plan.front.spans(0.16)[0]!;
const [rear, nose] = plan.side.spans(0.16)[0]!;
const body = box(right - left, 0.273, nose - rear)
  .round(0.018, 1)
  .up(0.1635);
const feet = plan.front
  .spans(0.01)
  .map(([a, b]) => box(b - a, 0.035, 0.1).at((a + b) / 2, 0.0175, 0));
const radio = { body, left: feet[0]!, right: feet[1]! };
console.log(plan.fit(radio)); // 1 is a perfect match
export default paint(radio, plan.project, 256);
```

- Print a table of `spans` every 5% of the height first, and plan the parts from it. Measure 2 cm inside a part: at a hem's
  very edge you get the leg.
- Limbs and torso are a `loft` or `tube` through rings whose width comes from the front and depth from the side. Four sides on a limb,
  five or six on a sleeve, six to eight on a torso and hair.
- For 256 triangles: head 30, hair 40, torso 45, arms 50, legs 50, feet 20, the rest in reserve.
- Give the head one wide flat plane in front, so the eyes land on a face that looks forward. Hair is a shell with the face left open.
- Aim for a fit of 0.85 in each view **before** you paint. Where outline and drawing disagree, the wrong colour lands: skin
  on a sleeve, ground at an edge, an eye on a cheek. Fix that in the shape, not in the paint.
- The preview must show the face from the front and from three quarters, and no smeared stripes down the sides. Stripes need another
  ring.

In the end say what you matched, what you made up, and what you couldn't check.
