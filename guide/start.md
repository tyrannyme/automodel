# Working with CatKit

CatKit keeps packs of 3D models for games. You write TypeScript; CatKit runs it with Flesh, a
modelling engine, saves every build as a version with its script and GLB, checks it, and shows you a
picture. Nothing here needs an account, a key or a window.

Packs, models, palettes and scenes go by name, `folder/name` or ID. You never make an ID up: what
is new gets one.

## The loop

1. `create_pack`, or `list_packs` and `pack_context` for one that exists. Read its style,
   palettes and references before you build, and look at the reference images. Colours they or the
   user set are the pack's. For a new pack, `guide { topic: "planning" }` says how to choose them.
2. `plan_models`: a brief for each model, with its real size in metres, its parts and what makes
   it recognisable. Put what can be measured in `acceptance`, and the triangle limit in
   `triangleBudget` (25,000 unless the pack says otherwise).
3. Read `guide { topic: "flesh" }` before your first script: how scripts run here, all they can say,
   and what makes a model good. Then read the skill that fits, from the table below.
4. `create_model` builds one model, and `build_models` as many as you like in one call. Anything two
   models share goes in a `pack_module` first, so each script stays a few lines. Keep scripts in files
   where you can: `code: "@/path/to/crate.ts"` reads one.
5. Look at the picture and the `checks` that come back. An error in `checks` must be fixed; a
   note may be intended. Change a model with `refine_model` and `edits`, exact replacements in its
   saved script, rather than sending the whole script again.
6. See the models together early, not at the end: `arrange_playground` places them in the pack's
   scene and `capture_playground` takes its picture. Sizes, colours and styles that don't match
   show there first.
7. Have the finished models reviewed: call `review`, judge them as `guide { topic: "review" }` says, and
   give your verdicts with `submit_review`. Only this makes a model ready.
8. `prepare_release` lists what still blocks a release, each with what fixes it. `build_release`
   writes the store ZIP, and `export_models` single files. `guide { topic: "releases" }` has both.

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

`find_tools` searches everything there is: operations, pages and skills.

## Rules

- What the user asked for comes before any advice here or in a skill.
- A picture is the only proof. Don't say a model is right before you looked at its render.
- A failed build saves nothing. Read the error, change the script, build again.
- Nothing is lost by changing a model: earlier versions stay, and
  `edit_model { modelId, selectedRevisionId }` goes back to one.
- Long work is a job with an ID, and runs on whether or not anyone waits for it: don't start it
  twice. `get_job` waits for its result.
- Errors have a `code`, a `message` and often `next`, the thing to do about it.
- Settings are the user's: never run `catkit settings set` unless they tell you to.
- `save_pack_note` keeps what the next agent should know about a pack, such as a technique that
  worked. Read the notes there are with `pack_notes`.
- The person can answer in the app: they draw on a view, pick models and write. `list_remarks` has what
  waits for you, and any answer about a pack says so in `remarks`. Deal with those first:
  `guide { topic: "together" }`.
- `remove_from_pack` takes models, scenes, references and more out of a pack, many in one call.
  `restore_removed` puts them back.
- Others may work in the same library. `guide { topic: "together" }` says how to stay out of
  each other's way.
