# Planning: the brief, a rough shape first, sets and variants, credit, and models from elsewhere

## A brief that can be checked

- Give the real size in metres, and compare the exported size with it: reading a measurement is not
  checking it.
- Put in `acceptance` what can be measured: the size, parts that must be there, pairs that must touch
  or must not intersect, a pivot that isn't at the bottom centre. Name a part that is meant to float in
  `separateParts`.
- When the brief names a triangle limit, set `triangleBudget`. A limit for the whole pack is the
  user's to set. Add up a plan's triangles before you run it, and spend them where the outline
  changes: a flat face needs no more than two.
- A simple prop, such as a crate, a barrel or a stool, is built straight from its brief.
  `read_asset_study` shows two made here, a barrel and a handcart, with their scripts. Read one before
  your first small prop.
- Anything else with a shape people know is better built from a picture than from words alone. Look at
  the pack's references, and at `search_reference_library` for models by other makers. If you can make or
  find a picture yourself, take one of the asset alone on a plain background, from three quarters
  and from the side, and add it with `add_references`.

## The rough shape first

A character, a creature, a vehicle, a building, or anything of several distinct parts gets a plan and
a blockout before detail. What the structure gets wrong costs the most to change later.

1. Write the plan in the brief: the features that make it recognisable, and for each whether it is
   modelled or painted; the triangles for each part; the materials.
2. Build the large masses, and the features that decide the structure, such as how the head and the
   face are made.
3. Judge it with `review { mode: "blockout" }` and rework what it finds. Once is usually enough: do it
   again only after you rebuilt a large part.
4. Then add detail, and compare each new picture with the one before.

## Sets and variants

- Build one that stands for the others and settle its look. Then move what they share into a
  `pack_module`, and make the rest from it.
- After a change to the module, rebuild its models and review them together, with a `scope` that says
  what changed.
- A colour that only one scene needs is `colors` on that instance in `arrange_playground`, not
  another model.

## Credit

`pack_context` shows a `userProfile` when the user filled one in. For models you made for them, fill
what is empty in the provenance with `edit_model`: `author` from its name, `license` from its
licence and `sourceUrl` from its website, and follow the wishes in its `about`. Leave empty what the
profile doesn't say, and never replace the credit of a model that came from someone else.

## Models from elsewhere

An imported, scanned or generated model is a starting point. It knows nothing of the brief.

- Put its front toward +Z in the GLB, its base on the ground and its origin at the bottom centre, and
  give it the brief's real size.
- Remove stray and doubled parts, and bring it within the triangle budget.
- Restyle it only when the pack asks for that. Otherwise keep its textures.
- Say in its provenance where it came from. Don't credit a generated model as made by hand.
- Review it as any other model.
