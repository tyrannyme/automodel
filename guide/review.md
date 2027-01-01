# Reviews: what to look for, what the checks say, and what makes a model ready

`review_start` runs the automatic checks first. Models that fail them come back as `settled` with what to
fix. The others come back as one numbered sheet, with the brief, the measurements, the rubric and
the review's ID. `next` is the `review_submit` call that answers it, with a place for every verdict.

Whoever built a model sees what they meant to build. If you can start a fresh agent, give it the
images, the `rubric` and the `items` from the result and nothing about how they were made, and
submit its verdicts with `independent: true`. If you can't, judge them yourself as
strictly and leave that out. The record says which it was.

- `revise` with every defect you see and where it is. Vague defects can't be fixed.
- `ready` only when you would ship it. A model that is fine is ready: don't invent defects.
- `lastFindings` are the defects of the last review: say in `previous` whether each is fixed.
- Changing a model after its renders makes the verdict stale. Review it again.
- `review_view { review, items, view }` gives a closer look at some of them.

If the user's setting `review-by` is `person`, they decide, and the result says how.

## What to look for

- **Small first.** Does the outline read in the thumbnail, or in the pack's world? A model that is fine on grey and lost
  in the game isn't finished.
- **Proportions** against the brief or the reference: the largest difference first.
- **The front is the front.** A door or a face seen from the back is turned in the script, not in the camera.
- **Joints.** Parts sink into each other. No air, no post through a roof, no beam end through a wall.
- **Depth, back and underside.** Thickness and hollow places are where a model that was only looked at from the front fails.
- **Materials apart.** Wood, cloth, metal and stone must differ in value and shine, not only in hue.
- **Family.** Same scale, edge softness and amount of detail as its neighbours. Review up to 12 together, with a `scope`
  that says what changed. A shared defect is fixed once, in the module.
- **Faces** at the game's size and at talking distance, `model_inspect { model, view: "portrait" }`: brow, hairline, eyes, nose, mouth, ears and neck one
  by one. A second brow, scalp through hair, a gap under a hat.
- **Clips** with `model_play`, which must have run before a model that moves can be ready.

Fix the largest defect first and look from the same view again. If tries run out, the model stays in progress: say
what still misses the brief.

## What the checks say

`errors` must be fixed: parts that touch nothing, faces of two colours in one plane, closed parts turned inside out, a broken GLB,
and whatever `acceptance` asked. `notes` are often meant, so judge them: gaps, crossings, a base off the ground.

`model_inspect { model, view: "contacts" }` draws each place up close, by `kind`. An `opening` is a rim with something inside: a hand
loose in a sleeve, a neck short of its collar. A `gap` is a slit you can see through. An `overlap` is two faces in one plane.
Geometry only chooses where to look. A chimney through a roof is meant, a purlin isn't.

`model_complexity` counts triangles, vertices, draws and pictures, and compares with the version before.
No check here proves how a model behaves in your engine. `pack_check { godot: true }` loads it in one.
