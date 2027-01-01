# Working with Automodel

Automodel keeps packs of 3D models for games. You write TypeScript; Automodel runs it with Flesh, a
modelling engine, saves every build as a version with its script and GLB, checks it, and shows you a
picture. Nothing here needs an account, a key or a window.

Packs, models, palettes and scenes go by name, `folder/name` or ID, and a version by its number. The
scene `Market — Overview` of the pack `Market` is also just `Overview`, as the window shows it. You
never make an ID up: what is new gets one. Lengths are metres and angles degrees, Y is up and the
front faces +Z, everywhere.

## The loop

1. `pack_create`, or `pack_list` and `pack_show` for one that exists. Before you build, read its style, colours,
   notes and references, and what the person said in `packRemarks`. Look at the reference images, first at its
   `leadReference` and `leadModels` if it has them: new models belong next to those. Colours they or the
   user set are the pack's. For a new pack, `guide { topic: "planning" }` says how to choose them.
2. `model_plan`: a brief for each model, with its real size in metres, its parts and what makes
   it recognisable. Put what can be measured in `acceptance`, and the triangle limit in
   `triangleBudget` (25,000 unless the pack says otherwise).
3. Read `guide { topic: "flesh" }` before your first script: how scripts run here, all they can say,
   and what makes a model good. Then read the skill that fits, from the table below.
4. `model_build { models: [{ model: "Crate", code }] }` builds one model, or as many as you like in one
   call. Anything two models share goes in a module first, with `module_save`, so each script stays a
   few lines. Keep scripts in files where you can: `code: "@/path/to/crate.ts"` reads one.
5. Look at the picture and the `checks` that come back. An error in `checks` must be fixed; a
   note may be intended. Change a model with `model_refine { models: [{ model: "Crate", edits: [{ old, new }] }] }`,
   exact replacements in its saved script, rather than sending the whole script again.
6. See the models together early, not at the end: `scene_arrange` places them in a scene of the
   pack and `scene_capture` takes its picture. Sizes, colours and styles that don't match
   show there first.
7. Have the finished models reviewed: call `review_start`, judge them as `guide { topic: "review" }` says, and
   give your verdicts with `review_submit`. Only this makes a model ready.
8. `pack_check` lists what still blocks a release, each with what fixes it. `pack_release`
   writes the release ZIP and keeps the pack's state under its version, and `model_export` writes single files. `guide { topic: "releases" }` has both.

**Never copy a pack to keep it as it was.** Before a rebuild, a new style or a trial, call
`pack_keep { name: "Before the rebuild" }`. `pack_compare` says what is different since, `model_inspect` with
`version` draws a model as it was, `pack_return` brings everything back, and `pack_release` with `state` releases it
again. Released states are there already: `pack_states` lists them. One model alone needs none of this:
every build is a version, and `model_edit` with `current` goes back to one.

## What to read for the job

| You make                                                   | Read                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------- |
| a new pack, a brief, a family, or you change an import     | page `planning`                                                  |
| pieces that snap together, doors, mounts, ground tiles     | page `kits`                                                      |
| props, furniture, weapons, buildings, smooth or low poly   | skill `stylized-props`                                           |
| voxels; a PlayStation look; a match to a drawing or sheet  | skills `voxel-art`; `ps1-style`; `reference-to-model`            |
| a character: body, face, hair, clothes, expressions        | skill `characters`                                               |
| any clip: walks, attacks, machines, animals, imported rigs | skill `character-animation`, and `platformer-moveset` for a hero |
| grass, bushes, trees, vines                                | skill `foliage`                                                  |
| moss, dirt, markings, a recolour, a texture of yours       | skill `surface-painting`; `polyhaven` for scanned, real surfaces |
| models for phones or crowds, things a few centimetres long | page `light`                                                     |
| a scene, a picture or a film of one                        | skill `scenes`                                                   |
| particles, trails and smoke                                | page `effects`                                                   |

`guide { topic: "scenes" }` reads a skill as it does a page. `find_tools` searches everything there is:
operations, pages and skills.

## Rules

- What the user asked for comes before any advice here or in a skill.
- A picture is the only proof. Don't say a model is right before you looked at its render. If an answer has
  `imageWarnings`, a picture wasn't sent or shows nothing: do what its `next` says first.
- A failed build saves nothing. Read the error, change the script, build again.
- Nothing is lost by changing a model: earlier versions stay, and
  `model_edit { edits: [{ models: ["Crate"], current: 2 }] }` goes back to one.
- Long work is a job with an ID, and runs on whether or not anyone waits for it: don't start it
  twice. `job_wait` waits for its result.
- Errors have a `code`, a `message` and often `next`, the thing to do about it.
- Settings are the user's: never run `automodel settings set` unless they tell you to.
- `pack_note` keeps what the next agent should know about a pack, such as a technique that
  worked. Read the notes there are with `pack_notes`.
- The person can answer in the app: they draw on a view, pick models and write. `remark_list` has what
  waits for you, and any answer about a pack says so in `remarks`. Deal with those first:
  `guide { topic: "together" }`.
- `pack_remove` takes models, scenes, references and more out of a pack, many in one call.
  `pack_put_back` puts them back.
- Others may work in the same library. `guide { topic: "together" }` says how to stay out of
  each other's way.
