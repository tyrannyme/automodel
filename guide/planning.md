# Planning: colours and style, a brief that can be checked, a rough shape first, families, credit, models from elsewhere

## A new pack's look

Read `pack_show` first, and open the references with `reference_show`: a file name says nothing about a
picture. Ask what a reference is for. A painting may set the colours and say nothing of a prop's size.

Colours the user asked for, and those in the pack's style, palettes and references, are the palette. Otherwise settle
them before the first model. `pack_create` with a name alone answers with `colourStarts`, three sets of colours drawn
for this pack.

1. For each set, picture the subject where those colours would be true: the place, the hour, the weather, what things
   are made and painted with.
2. Build on the set that gives the most particular picture. Keep its main hue, its strength and how dark or pale it is.
   Move single colours as far as real materials there need.
3. Give each colour a role: the large areas, the second materials, and the accent for what players must notice. The
   backdrop is for skies and ground.
4. Write the colours, their roles and why they belong here into the style with `pack_edit`, and save them with
   `palette_save`: scripts then read them from `"pack"`.

The style also says what every model must agree on: smooth or faceted, how far proportions are exaggerated, the size of
the smallest detail, the camera's distance, triangles, and the unit or grid. A decision about one model goes in its
brief, not in the style.

## A brief that can be checked

- Give the real size in metres, and compare the exported size with it: reading a measurement is not
  checking it.
- Put in `acceptance` what can be measured: `size: { width, height, depth }` along x, y and z, `requiredParts`, pairs that must touch
  (`mustTouch`) or must not cross (`mustNotIntersect`), and a `pivot` that isn't at the bottom centre, with its reason,
  such as `{ y: "any", z: "min", reason: "Its back is on a wall" }`. Name a part that is meant to float in `separateParts`. A trailing
  `*` matches a prefix: `["leg*", "body"]`.
- When the brief names a triangle limit, set `triangleBudget`. A limit for the whole pack is the
  user's to set. Add up a plan's triangles before you run it, and spend them where the outline
  changes: a flat face needs no more than two.
- A simple prop, such as a crate, a barrel or a stool, is built straight from its brief.
- Anything else with a shape people know is better built from a picture than from words alone. Look at
  the pack's references, and at `study_search` for models by other makers. If you can make or
  find a picture yourself, take one of the thing alone on a plain background, from three quarters
  and from the side, and add it with `reference_add`.

## The rough shape first

A character, a creature, a vehicle, a building, or anything of several distinct parts gets a plan and
a blockout before detail. What the structure gets wrong costs the most to change later.

1. Write the plan in the brief: the features that make it recognisable, and for each whether it is
   modelled or painted; the triangles for each part; the materials.
2. Build the large masses, and the features that decide the structure, such as how the head and the
   face are made.
3. Judge it with `review_start { models, mode: "blockout" }` and rework what it finds. Once is usually enough: do it
   again only after you rebuilt a large part.
4. Then add detail, and compare each new picture with the one before.

## Families

- Build one that stands for the others and settle its look. Then move what they share into a
  module, with `module_save`, whose functions take what varies, and make the rest from it.
- While taste is still open, show the user two or three really different treatments of that one, in the same light and
  from the same camera, before you repeat a choice twenty times.
- Vary what identifies each: age, build, posture, face, the one odd prop. Keep scale and surface the same.
- After a change to the module, `model_refine { module }` rebuilds its models. Review them together, with a `scope` that says
  what changed.
- A place needs more than its hero: ground, a path, something tall behind, plants of different heights, small things near the
  camera. Plan these as models too.
- A colour that only one scene needs is `colors` on that copy in `scene_arrange`, not
  another model.

## Credit

`pack_show` has a `profile` when the user filled one in. For models you made for them, fill
what is empty in the `provenance` with `model_edit`: `author` from its name, `license` from its
licence and `sourceUrl` from its website, and follow the wishes in its `about`. Leave empty what the
profile doesn't say, and never replace the credit of a model that came from someone else.

## Models from elsewhere

An imported, scanned or generated model is a starting point. It knows nothing of the brief.
`guide { topic: "flesh" }` shows how a script changes one, under "Old models and finished files".

- Put its front toward +Z, its base on the ground and its origin at the bottom centre, and
  give it the brief's real size.
- Remove stray and doubled parts, and bring it within the triangle budget: `.simplify(3000)` on its heaviest
  part, then look at the outline.
- Restyle it only when the pack asks for that. Otherwise keep its textures.
- Say in its provenance where it came from. Don't credit a generated model as made by hand.
- Review it as any other model.
