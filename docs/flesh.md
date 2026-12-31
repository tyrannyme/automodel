# How CatKit runs Flesh

[Flesh](https://github.com/tyrannyme/flesh) is a modelling engine in WebAssembly. It builds every model
from a TypeScript script, and it checks, draws and converts finished files. CatKit ships it as a
dependency at an exact version: nothing has to be installed. This page is for people changing
`src/engine/flesh/`, `src/engine/lib/flesh.ts`, `src/engine/lib/flesh-job.ts` or
`src/main/model-convert.ts`. What a script can say is in the [guide](../guide/flesh.md).

## Scripts

- `runFleshJob` (`src/engine/lib/flesh-job.ts`) runs one script in a process of its own,
  `src/engine/flesh/job.ts`. The process ends with the answer, a cancel or the time limit: 3 minutes, or
  `timeoutSeconds` up to 10. It also ends within a second or two of its engine, however that ended.
- `create_model` and `refine_model` with `rebuild` build from nothing. `scriptBase` is `empty` then.
- Code for a finished file, one without a script for Flesh, gets the file's shapes from `"model"` and exports
  `moving(model, { parts, clips })` with what changes. The rest stays as it was. `scriptBase` is `parent`, so
  later `edits` run on the same file again, and so does other `code`, which replaces the script. A script that
  exports only shapes makes a still model, and `notes` say which clips, bones and sockets are gone.
- `query_model` runs a script about a saved GLB, returns what it printed and saves nothing.
- `"pack"` gives the pack's palette by colour name and the references of `referenceIds`, by ID, by name
  (`references["Side view"]` or `references.side_view`) and in the order given. JPEGs become PNGs on the way. A WebP
  reference is refused with what to do.
- A script that passes its limit fails with `FleshTimeoutError`, which the tools pass on as it is: the script may be
  right and only slow. Any other error names the line of the script, and of the module it called, with the last
  2,000 characters the script printed.
- One script gives the same file everywhere, byte for byte: Flesh brings its own mathematics, packs its
  pictures itself and refuses a script the date and chance without a seed.

### What a script can reach

The process gets an empty environment and Node's permission wall, which lets it read Flesh and CatKit's own job file, and
write or start nothing. A script can import `flesh`, `pack`, `model` and the pack's modules by
name; `process`, `require` and `fetch` are taken away before it runs. Node 24's wall has no gate for the
network, so there the missing names are all that closes it. This stops mistakes and curiosity, not somebody
determined to break JavaScript's runtime. A script can still use a processor until its limit, and up to 4 GB of
memory.

## Checks and pictures

`measureChecks` and `renderPreview` (`src/engine/lib/model-preview.ts`) ask `lookWithFlesh`
(`src/engine/lib/flesh.ts`), which works on the finished GLB in a thread of its own with a limit of
60 seconds. The code that draws is CatKit's, `src/engine/flesh/looks.ts`, on Flesh's rasterizer: no graphics card, no
browser, and the same picture on every computer.

- One sun and a soft sky light a view. No light bounces from one surface to another.
- `wireframe` draws the exported triangles on grey clay from the front three-quarter view at 768 px.
- `contacts` shows up to nine places: what the checks named, then slits and crossings between parts.
- A file Flesh can't read, such as one with compressed meshes, is an error that says so.

## Side by side

A build, a check and a picture each take a place. There is one for every two processor threads and every 2 GB of memory,
8 at most (`src/engine/flesh/places.ts`). [The engine](cli.md#the-engine) hands them out in turns between those who ask, so one
agent's fifty builds don't hold up another's single one.

Building a painted figure of about 3 seconds and drawing its review sheet, on 24 threads at low priority:

| At once | Models a minute | Seconds for one | Memory |
| ------: | --------------: | --------------: | -----: |
|       1 |              21 |             2.8 | 0.5 GB |
|       2 |              41 |             2.9 | 0.9 GB |
|       4 |              82 |             2.9 | 1.5 GB |
|       8 |             139 |             3.3 | 2.8 GB |
|      12 |             176 |             3.9 | 4.1 GB |
|      16 |             196 |             4.5 | 5.4 GB |

Past 8 each model waits longer for its processor than the others gain, and the computer is also somebody's desktop.
A small model takes about half a second in all, most of it starting its process.

## FBX

`src/main/model-convert.ts` reads and writes FBX with Flesh. A release keeps each copy beside its GLB
with the converter's version (`src/main/fbx-copies.ts`): raise it when a newer Flesh writes files differently, and every copy
is made again. For Unreal, `export_models` with `for: "unreal"` writes one file per clip, with vertex colours as linear light.

## Models from before

Models made with Blender and Python keep all they have. They open, show their script, are checked, drawn, exported and
released, and a version's .blend stays in the pack and ships in `Blend/`. `src/shared/script-language.ts` tells a Python
script apart: none runs, and sending one is an error that says how to go on. To change such a model, start from its GLB
as above, or write it anew. `guide { topic: "moving" }` is a dictionary from Blender's Python to Flesh.

Saved data keeps its spelling: `source: "blender"`, `blendPath` and `.py` files. The tools answer to
the names they had, such as `blender_create_model`, without being listed.

## Another Flesh

`CATKIT_FLESH=<folder>` has CatKit use another copy, to try a change to Flesh itself. The folder holds
`flesh.wasm`, `src/ts` and `docs/guide.md`. `package.json` names the version CatKit ships.
