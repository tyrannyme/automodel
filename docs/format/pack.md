# A pack on disk

A pack is a folder, `packs/<pack id>/` in [the library](library.md), with one file that says what it
holds, `pack.json`, and the files that it names. [`pack.schema.json`](pack.schema.json) is the JSON
Schema (draft 7) of `pack.json`. This page says what the schema can't: units, defaults, how files are
named, and what must hold between fields. Follow [the rules for writing and locking](library.md#writing-files)
for every change.

[`fixtures/format/packs-data/packs/`](../../fixtures/format/packs-data/packs) has two packs in this
format: *Every field*, and *An older pack* with what only older ones have.

## The folder

| Path | Named in `pack.json` | What |
| --- | --- | --- |
| `pack.json` | | Everything below |
| `models/<model id>/<revision id>.glb` | `path` | A version of a model |
| the same `.ts` or `.py` | `scriptPath` | The script that made it |
| the same `.vox` | `voxPath` | Its voxels |
| the same `.blend` | `blendPath` | Its Blender file, in older packs |
| the same `.turnaround.png` | no | [A picture of it](#files-that-packjson-doesnt-name) |
| the same `.checked.fbx`, `.checked.json` | no | Its FBX copy |
| the same `.fbx` | no | An FBX copy of an older CatKit. Nothing reads it |
| `models/<model id>/references/<uuid>.<png, jpg or webp>` | the model's `references` | A model's own reference |
| `references/<uuid>.<png, jpg or webp>` | `references` | A reference |
| `modules/<name>/<hash>.<ts or py>` | `modules`, and `modules` of versions | A version of a script module |
| `effects/versions/<set>/<hash>.fx.json` | `effectSets`, by its parts | A version of an effect set |
| `effects/<set>.fx.json` | no | A copy of its current version |
| `documents/<document id>/source.<md or pdf>` | `documents` | A document |
| `documents/<document id>/text.json` | by the ID | Its text, a list with one string for each page |
| `documents/<document id>/pages/<n>.webp` | by the ID | A PDF's pages as pictures, from 1 |
| `environments/<slug>-<hash>.<hdr or exr>`, and `.png` | `hdris` | A sky and its preview |
| `captures/<uuid>.png` | `captures` | A picture of a scene |
| `films/<uuid>.<webm or gif>` | `films` | A film of a shot |
| `remarks/<uuid>.json`, `.png` | no | [Remarks](remarks.md) |
| `removed/<uuid>.json` | no | [What was removed](#removals), so that it can come back |
| `reviews/<model id>/…` | no | [Pictures that reviewers saw](#files-that-packjson-doesnt-name) |
| `checks/godot-<time>.json` | no | Reports of the pack check |
| `annotations/`, `chat-images/`, `chat-memory/` | in part | [The old chat](#older-packs) |

Ignore files you don't know, and keep them. `.env`, `.env.*`, `providers.json`, `credentials.json` and
`secrets.json`, in any case, never go into a backup, so don't use those names.

### Limits

Checked when a file is added. A reader needn't check them, except where it opens a file of somebody
else's.

| File | Limit |
| --- | --- |
| GLB | 80 MB, one file with nothing outside it, glTF 2.0 |
| Script | 1 MB |
| VOX | 64 MB, starts with `VOX ` |
| Reference | 15 MB, PNG, JPEG or WebP |
| Capture, turnaround, remark's picture | 30 MB, PNG |
| Film | 200 MB, 30 seconds |
| Module | 40,000 characters; 256 modules in a pack |
| Markdown, PDF | 5 MB; 200 MB and 500 pages |
| Sky | 64 MB |

### How names are made

| Name | How |
| --- | --- |
| IDs of packs, models, versions, scenes, references, documents, notes, captures, films, remarks | A new random UUID |
| A module's version | The first 12 hex digits of the hash of the file |
| An effect set's version | The first 16 hex digits of the hash of the file |
| A sky | [The slug](#slugs) of its name, `-`, and the first 8 hex digits of the hash of the file. A map that the pack already has, by hash and ending, isn't added again |

Files named by a hash or a UUID never change, so an old version stays readable after the item moves on.
Before you use a hash-named file again, compare its contents, and write it again if they differ.

#### Slugs

Take the name in Unicode form NFKD, in lower case. Replace each run of anything but `a`–`z` and
`0`–`9` with one `-`. Drop one `-` at each end. Keep the first 80 characters. If nothing is left, it
is `model`. If Windows [keeps the name for a device](#names-that-work-everywhere), add `-asset`.
`Café № 2` is `cafe-no-2`.

#### Names that work everywhere

A module's name, each part of a `folder`, and each part of a file's path must not

- be empty, end in a dot or a space, or have one of `<>:"/\|?*` or a character below U+0020;
- be a device on Windows, in any case, alone or before a dot, with or without spaces between:
  `con`, `prn`, `aux`, `nul`, `conin$`, `conout$`, and `com` or `lpt` with one of `1`–`9`, `¹`, `²`, `³`;
- be `__proto__`, `constructor` or `prototype`;
- be one of the key files above.

## Reading

1. Read and parse `pack.json`. If it isn't JSON, the pack is damaged.
2. If `schemaVersion` is an integer over 1, a newer CatKit saved it: refuse it and change nothing.
3. If `schemaVersion` isn't 1, or `models`, `scenes`, `captures` or `references` isn't a list, the pack
   is damaged.

CatKit checks no more than that, changes nothing on reading, and fills in no defaults in the file.
[A restored backup](backup.md#what-packjson-must-hold) is checked much further. Treat a missing
optional field as its default below, and `null` in one as missing.

IDs in older packs can be other text of letters, digits, `_` and `-`, except the IDs of the pack,
models, versions, scenes, references and documents, which always match `^[a-f0-9-]{36}$`.

## Writing

- Write compact JSON: no spaces, no line end. `{"schemaVersion":1,` must be the first bytes. CatKit
  then knows the format without parsing the file; it does accept other JSON, more slowly.
- Keep the order of all other fields as you read them, and numbers at the full precision of a
  double. CatKit doesn't need either, but a file that changes little is easier to compare.
- `updatedAt` becomes the time of the save, except when only `favorite` or `coverCapture` changes.
- Files that the pack stops naming stay, except [a removed document's and sky's](#removals).

Each save checks two things and fails if they don't hold: `films` has the shape in the schema, and
`world` names a shot that its scene has. Saving a scene also needs, in that scene: the ranges below, every object's
model, every `attached.to`, every effect in its set, the `hdri` among `hdris`, and the spot of an effect that is newly hung
from it. Another version of a model can lack a clip, a `part`, an effect's
spot or the `spot` of an `attached`. That never keeps a scene from being saved, and all of it stays as it is. Drawn, an object
without its clip is at rest, an attached one stays in its place, and an effect without its spot isn't there. A scene with a `part` that
is missing can't be drawn, and the error names the object.

### Fields you don't know

Keep them: write back every object with the fields you read. CatKit does so for the pack and for each
item that it changes in place, and no unknown field makes a save or a restore fail. These are the exceptions.

| Where | What happens to an unknown field |
| --- | --- |
| The pack, a model, a version, a reference, a document, a sky, a scene, an object, a group, a review, an effect set, the old chat, a [remark](remarks.md), and a scene's `environment`, its `hdri` and `postprocessing` | Stays |
| `terrain`, `water`, a light, a particle emitter, a scene's effect, one of an object's `colors`, its `pose` | Lost when an agent gives that item, or its list, anew. Stays otherwise |
| A palette, a note, `workCheckpoint`, `world`, a model's `provenance` | Lost when that item is saved again. Stays otherwise |
| A module | Lost when the module is saved again |
| A shot, its `camera` or `film` | Lost when a shot of that name is saved again |
| `acceptance` | Lost when it is set again |
| A release in `releaseHistory` | Lost when the same version is built again |
| An effect set's file | The file can't be read |
| An item copied to another pack | Only the fields that a copy has are copied |

What agents give CatKit is held to stricter rules: a tool refuses a field that it doesn't know.

### What a save changes by itself

| When | What else changes |
| --- | --- |
| A version is added | It is the last in `revisions`, `selectedRevisionId` names it, and the model's `status` is `in-progress` |
| Another version is selected | A `ready` model becomes `in-progress`, unless the last `ready` review of that version has the verdict `ready` |
| A scene is saved | Groups without members go, and so does an object's `groupId` that names no group. `world` goes if its shot did |
| A scene is removed | `world` and `showcaseSceneId` go if they name it, and its entries in `captureScenes`. The last scene can't be removed |
| A model is removed | Its objects go from every scene, with groups left empty, effects attached to those objects, and the `attached` of objects that hung from them. What a film says of them stays, and does nothing |
| An object that others hang from is removed | The same for its effects and the objects that hung from it |
| A capture is removed | Its entries in `captureNames` and `captureScenes`, and `coverCapture` if it names it |
| The last sky is removed | `hdris` goes |
| An effect set changes | Its `reviews` go. An effect that a scene uses can't be removed |
| A review is added | Only a model's last 4 stay |
| A release is built again under the same version | The older entry goes, and the new one is last |

## Units and axes

- Lengths are metres, except in effects, which count in millimetres. Colours are sRGB.
- Scenes and GLBs are right-handed with **Y up**. The front of a model faces **+Z**.
- An object's `rotation` is in **radians**: Euler angles in the order X, Y, Z about the object's own
  axes, so the matrix is `Rx · Ry · Rz`. A spot light's `angle` is in radians too. Every other angle
  is in **degrees**.
- An azimuth is measured around Y: 0 is +Z, 90 is +X. An elevation is measured up from the horizon.
- **Only `acceptance` has other axes**: Z up, the front at −Y. Its X, Y and Z are the GLB's X, −Z and Y.
  Width is along X, depth along its Y, height along its Z.

## pack.json

A field with a `?` can be missing.

| Field | Type | |
| --- | --- | --- |
| `schemaVersion` | `1` | |
| `id` | UUID | The folder's name |
| `name` | text | Not empty. The command and the tools take up to 120 characters |
| `sample` | boolean | The example pack that the app makes |
| `favorite?` | `true` | Listed first. Left out rather than false |
| `coverCapture?` | text | The path of the capture that stands for the pack. When it is missing, or not in `captures`: the last capture |
| `createdAt`, `updatedAt` | time | |
| `styleNotes` | text | How the pack should look. May be empty |
| `palettes?` | list, up to 16 | [Palettes](#palettes) |
| `triangleBudget?` | 1–1,000,000 | The most triangles of a model without its own. 25,000 when missing |
| `modules?` | list, up to 256 | [Modules](#modules). Names are unique |
| `effectSets?` | list | [Effect sets](#effect-sets). Names are unique |
| `references` | list | [References](#references) for the whole pack |
| `documents?` | list | [Documents](#documents) |
| `hdris?` | list | [Skies](#skies). Paths are unique. Left out rather than empty |
| `models` | list | [Models](#models) |
| `scenes` | list, at least 1 | [Scenes](#scenes) |
| `captures` | list of text | Paths, oldest first |
| `captureNames?` | object | Names people gave captures: up to 120 characters, by path |
| `captureScenes?` | object | The ID of the scene a capture shows, by path. Missing for some captures |
| `world?` | object | [The scene models are looked at in](#world-and-films) |
| `films?` | list | [Films](#world-and-films), oldest first |
| `workCheckpoint?` | object | [Where the work stood](#notes-and-the-checkpoint) |
| `notes?` | list, up to 24 | [Notes](#notes-and-the-checkpoint) |
| `license?` | text, up to 100,000 | A licence's name, such as `CC-BY-4.0`, or the whole text of another. Left out rather than blank |
| `releaseNotes?` | text, up to 20,000 | The start of a release's README. Left out rather than blank |
| `keepPartNames?` | `true` | A release keeps the name of every part. Left out rather than false |
| `releaseFbx?` | `false` | A release has no FBX files. Missing means that it has |
| `noTextures?` | `true` | The pack's models use plain colours only. Left out rather than false |
| `showcaseSceneId?` | UUID | The scene a release shows. The first scene when missing |
| `releaseHistory?` | list | [Releases](#release-records), oldest first |
| `annotations?`, `chatImages?`, `threads?`, `activeThreadId?` | | [The old chat](#older-packs) |

The smallest pack, as CatKit makes one:

```json
{"schemaVersion":1,"id":"6c1d7a1e-52a4-4c0a-9f0e-3f1b8c5d2e10","name":"Garden","sample":false,"createdAt":"2026-01-02T03:04:05.678Z","updatedAt":"2026-01-02T03:04:05.678Z","styleNotes":"","references":[],"models":[],"scenes":[{"id":"0f9c2b7a-6d3e-4b1f-8a5c-7e2d9b4f6a31","name":"Playground","objects":[],"background":"cream","ground":"plain","lighting":"studio","camera":[5.5,4.5,7]}],"captures":[]}
```

## Models

| Field | Type | |
| --- | --- | --- |
| `id` | UUID | |
| `name` | text | Not empty. Names can repeat |
| `brief` | text | What it should be. May be empty |
| `tags` | list of text | Without spaces around them, each once |
| `status` | `planned`, `in-progress`, `ready` | |
| `references` | list | [References](#references) for this model only |
| `revisions` | list | [Versions](#versions), oldest first |
| `selectedRevisionId` | UUID or `null` | The version in use, one of `revisions`. `null` while there is none |
| `folder?` | text, up to 240 | Where lists and a release put it: names joined with `/`, such as `props/market`. Each has 1–80 letters, digits, spaces, `_`, `.` or `-`, and [works everywhere](#names-that-work-everywhere). Empty means none |
| `role?` | `deliverable`, `scene-support` | `deliverable` when missing. The other is left out of a release |
| `collision?` | `box`, `convex`, `trimesh`, `none` | Its shape in a release. When missing, [the shape that fits](../releases.md#collision) |
| `provenance?` | object | `author?` and `license?` up to 200 characters, `sourceUrl?` up to 500. Left out rather than empty |
| `triangleBudget?` | 1–1,000,000 | The pack's when missing |
| `acceptance?` | object | [What it must meet](#acceptance) |
| `reviews?` | list, up to 4 | [Reviews](#reviews), oldest first |

### Versions

A version never changes and never goes while its model stays. People see it by its number, which is
its place in `revisions`, counted from 1.

| Field | Type | |
| --- | --- | --- |
| `id` | UUID | |
| `parentRevisionId?` | UUID | The version of the same model that it was made from |
| `path` | text | `models/<model id>/<id>.glb` |
| `scriptPath?` | text | The same with `.ts`. `.py` in older packs |
| `scriptBase?` | `empty`, `parent` | What the script starts from: nothing, so it makes the whole model, or the parent's model. Only with `scriptPath` |
| `blendPath?`, `voxPath?` | text | The same with `.blend` and `.vox` |
| `modules?` | object | The path of each module version that the script ran with, by the module's name. Those files exist, also when the pack's module has moved on or gone |
| `paletteId?` | ID | The palette the script ran with. It may be gone |
| `referenceIds?` | list, up to 4 | The references the script ran with, of the pack or the model. They may be gone |
| `polyhaven?` | list, up to 16 | [Poly Haven assets](#poly-haven) in it |
| `tripo?` | object | The Tripo task that made it, in older packs. See the schema |
| `source` | text | `flesh`: a script. `import`: a file. `sample`: CatKit's examples. `blender`, `tripo`, `meshy`: older packs |
| `note` | text | What changed. May be empty |
| `createdAt` | time | |
| `jobId?` | text | [The job](library.md#jobs) that saved it |

A copy from another pack has new model and version IDs, only the selected version, and the note
`Copied from <pack> / <model> v<n>`.

### Acceptance

What a builder declared that a model must meet. Every field can be missing. CatKit writes no `null`
and no empty list here. [Mind the axes](#units-and-axes): Z is up.

| Field | Type | |
| --- | --- | --- |
| `maxMaterials` | integer from 1 | |
| `size` | `width?`, `depth?`, `height?` in metres, `tolerance?` 0.01–1 | The bounds, along X, Y and Z. The tolerance is a fraction, 0.1 when missing |
| `requiredParts` | up to 40 part names | Parts that must be there |
| `mustTouch`, `mustNotIntersect`, `allowedGaps` | up to 40 pairs of part names | |
| `inwardParts`, `separateParts` | up to 40 part names | Parts whose faces point inwards, and parts that stand apart, on purpose |
| `voxelSize` | 0.001–10 | Metres a voxel |
| `edges` | `xMin?`, `xMax?`, `yMin?`, `yMax?`, names | The sides of a ground tile. Those of one name match across the pack |
| `grid` | `x?`, `y?`, `z?`, over 0 and up to 100 | Metres a cell, along each axis that must tile |
| `skeleton` | `humanoid` | |
| `pivot` | `x`, `y`, `z`: `min`, `center`, `max` or `any`; `reason`, 1–200 characters | The point of the bounds that is at the origin, when it isn't the bottom centre. With `edges` it is always `center`, `center`, `any`, and the reason is `Tile centre at level zero` |

A part name has 1–120 characters. It is a node's name in the GLB, ignoring case and an ending such as
`.001`. A `*` at its end stands for any ending.

### Reviews

| Field | Type | |
| --- | --- | --- |
| `mode` | `ready`, `blockout` | A finished model, or its first shapes |
| `revisionId` | UUID | The version that was judged. A reader should expect one that isn't there |
| `verdict` | `ready`, `revise` | |
| `defects` | list of text | What to fix |
| `face?` | object | A character's face: a line for each of `forehead`, `brow`, `hairline`, `eyes`, `nose`, `mouth`, `ears` and `neckSeam` |
| `reviewer` | text | Who judged, in words |
| `at` | time | |
| `key?`, `briefKey?` | 64 hex digits, 16 in some older packs | Hashes of all that the review looked at, so that the engine can use a verdict again. Copy them, and leave them out of a review you add: it is then never used again |
| `referenceIds?` | list | The references the reviewer saw |

A `ready` review sets the model's `status` in the same save: `ready` if it approves, `in-progress` if not.

## References

| Field | Type | |
| --- | --- | --- |
| `id` | UUID | Also the file's name |
| `name` | text, up to 120 | |
| `note` | text | What it is for. May be empty |
| `path` | text | `references/<id>.<ending>`, or `models/<model id>/references/<id>.<ending>`. `.png`, `.jpg` or `.webp` |
| `createdAt` | time | |
| `polyhaven?` | object | The texture it is a map of |

### Poly Haven

`id`, `name`, `type` (`textures`, `hdris` or `models`), `url`, `authors` (a list of names), `license`
(always `CC0-1.0`) and `resolution`, such as `1k`.

## Documents

| Field | Type | |
| --- | --- | --- |
| `id` | UUID | The folder's name |
| `name` | text, up to 120 | The file's name when it was added |
| `note` | text | May be empty |
| `kind` | `markdown`, `pdf` | |
| `path` | text | `documents/<id>/source.md` or `source.pdf` |
| `pageCount` | integer from 1 | The length of the list in `text.json` |
| `createdAt` | time | |

`text.json` is compact JSON. A PDF's page without text is an empty string, and each page has a picture
`pages/<n>.webp`, at most 1,600 pixels on its longer side. Markdown is cut into pages of up to 8,000
characters, at a heading, a blank line or a line end if one is in the second half of the page.
Joined, the pages are exactly the file's text.

## Skies

| Field | Type | |
| --- | --- | --- |
| `path` | text | `environments/<slug>-<hash>.hdr` or `.exr`. Scenes name the sky by it |
| `previewPath` | text | The same with `.png` |
| `name` | text, up to 120 | |
| `bytes`, `width`, `height` | integers | The file's size and the map's pixels |
| `scale` | number | What to multiply the file's radiance by. It brings each map to the brightness of CatKit's default light |
| `sun?` | object | The sun in the map: `azimuth` and `elevation` in degrees, `color`, and `intensity` as a scene's `sunIntensity`. Missing when the map has none |
| `provenance?` | object | As a model's |
| `polyhaven?` | object | [The asset](#poly-haven) it was downloaded as |
| `createdAt` | time | |

A sky that a scene uses can't be removed. If you can't measure a map, `scale` 1 and no `sun` are valid.

## Modules

| Field | Type | |
| --- | --- | --- |
| `name` | `^[a-z][a-z0-9_]{0,47}$` | What scripts import. Not `flesh`, `pack` or `model`, and [a name that works everywhere](#names-that-work-everywhere) |
| `path` | text | The current version, `modules/<name>/<hash>.ts`, or `.py` |
| `updatedAt` | time | |
| `copiedFrom?` | text | `<pack> / <name> <hash>`, when its history starts in another pack |

Older versions stay in the folder and aren't listed. A `.py` module is only read: a `.ts` module can't
take its name.

## Effect sets

| Field | Type | |
| --- | --- | --- |
| `name` | `^[a-z][a-z0-9_]{0,63}$` | Not a device's name |
| `version` | 16 hex digits | The file is `effects/versions/<name>/<version>.fx.json` |
| `effects` | list of text | The names of the effects in the file, in its order |
| `reviews?` | object | By an effect's name: `verdict`, `ready` or `revise`, and `defects`, which is empty exactly when it is `ready` |

[CatKit effects](../effects.md) describes what is in the file. The version is the hash of its bytes, so
the layout counts. It is this, with a line end after the last `}}`, and every row on a line of its own
as compact JSON:

```text
{"format":"particle-effects","version":1,
"kinds":{
"spark":{"shape":"streak","colors":["FFFAD0","tint"],"life":[10,20],"radius":[30,4]}},
"effects":{
"burst":{"emit":[{"kind":"spark","count":12}]}}}
```

Any layout can be read, as long as the version is the hash of the file that is there. Files with the
older `format` name `catkit-effects` are read too, and get the new one when the set is next saved.

## Palettes

| Field | Type | |
| --- | --- | --- |
| `id` | ID | |
| `name` | text, 1–100 | |
| `colors` | list, 2–32 | `name` of 1–60 characters, unique in the palette ignoring case; `color`; `shadow?` and `highlight?` |
| `copiedFrom?` | text, up to 240 | `<pack> / <palette>` |

Colours here and in scenes are `#` and six hex digits in either case.

## Notes and the checkpoint

A note has `id`, `title` (1–120 characters), `text` (1–1,200) and `updatedAt`. `workCheckpoint` has
`objective`, `completed` (up to 12), `next` (up to 8), `issues` (up to 8), each entry 1–1,200
characters, and `updatedAt`. Text is kept without spaces around it.

## Scenes

| Field | Type | When missing |
| --- | --- | --- |
| `id` | UUID | |
| `name` | text | |
| `objects` | list of [objects](#objects) | |
| `groups?` | list, up to 1,000, of `id` (1–100 characters) and `name` (1–80) | No groups |
| `background` | `cream`, `sky`, `slate` | |
| `ground` | `plain`, `grid`, `none` | |
| `lighting` | `studio`, `warm`, `dusk` | |
| `environment?` | [object](#environment) | All its defaults |
| `terrain?`, `water?` | [objects](#terrain-and-water) | None |
| `lights?` | list, up to 12, of [lights](#lights) | None |
| `particles?` | list, up to 8, of [emitters](#particles-and-effects) | None |
| `effects?` | list of [effects](#particles-and-effects) | None |
| `postprocessing?` | [object](#postprocessing) | Off |
| `camera` | position | |
| `cameraTarget?` | position | `[0, 0.7, 0]` |
| `cameraProjection?` | `perspective`, `orthographic` | `perspective` |
| `cameraFov?` | degrees, vertical | 36 |
| `cameraViewHeight?` | metres | Worked out from the field of view and the distance to the target |
| `shots?` | list of [shots](#shots) | None |

IDs are unique among a scene's objects, groups, shots, lights and emitters, each on its own.

### Objects

| Field | Type | |
| --- | --- | --- |
| `id` | text | 1–100 letters, digits, `_` or `-`; a UUID when new |
| `modelId` | UUID | A model of the pack. It shows the model's selected version |
| `position` | `[x, y, z]` | Of the model's origin |
| `rotation` | `[x, y, z]` | [Radians](#units-and-axes) |
| `scale` | number over 0 | The same along each axis |
| `hidden?` | boolean | False when missing |
| `part?` | text | Shows only the GLB node of this name and what is under it. Everything that the nodes above it do to it is left out, and so is its own offset: `position` places the node's origin. Its own rotation and scale stay |
| `groupId?` | text | One of the scene's `groups`. A group has no place of its own |
| `colors?` | object, up to 64 | This copy's colours: `color`, `shadow?` and `highlight?`, by the slot's name of 1–100 characters. A slot is a material's name, or a colour's name in a palette texture |
| `pose?` | object | Holds the object in one moment of a clip: `clip`, the name of an animation in the model's GLB, and `seconds` from its start, 0 or more. Missing, it stands in its rest pose |
| `attached?` | object | `to`, the ID of another object of the scene; `spot`, a node of that object's model; `with?`, a node of its own model that meets the spot, or its origin when missing. Both nodes have names that start with `socket_`, in either case. [Where that puts it](#attached-pieces) |

#### Attached pieces

`position`, `rotation` and `scale` are always the object's own place in the scene, attached or not. The
link only says what to do later: move, turn or scale an object, and everything attached to it, directly or
not, moves, turns and scales about it by the same change. Move, turn or scale an attached object alone, and its
`attached` goes. Links must name objects of the scene and never form a ring.

Attaching a piece gives it its place, and the piece keeps its own `scale`:

- Without `with`, its origin is at the spot, and its axes are the spot's.
- With `with`, that node is at the spot and faces it: their Y axes are the same, and X and Z point the opposite ways.
  The piece's rotation is `spot · half a turn about Y · inverse of the with node`.

The spot's rotation includes its object's. The scales of nodes count for where a spot is, never for its rotation.

A pose is the clip's own: every node, bone and morph target that the clip moves is where the animation has it at that
time, by glTF's rules, and the rest is at rest. After the clip's last key it is the last key. A clip that the selected version doesn't
have leaves the object at rest. It isn't an error, and the pose stays saved for a version that has it. `part` and `pose` don't go together: if a file has both, ignore the pose. A
spot is where the pose has it, so whoever changes the pose of an object also moves what is attached to it, so that
each piece meets its spot again. The clip that a film gives an object replaces its pose while the film lasts.

### Environment

Every field can be missing. An empty `environment` is left out.

| Field | Range | When missing |
| --- | --- | --- |
| `backgroundColor` | colour | By `background`: cream `#f2efe6`, sky `#dce9ec`, slate `#303943` |
| `groundColor` | colour | Slate `#444f59`, otherwise `#e7e2d5` |
| `skyTopColor` | colour | `backgroundColor` if it is there; otherwise cream `#dedbd4`, sky `#85bad7`, slate `#303943` |
| `skyHorizonColor` | colour | `backgroundColor` if it is there; otherwise cream `#f2efe6`, sky `#e8f3f2`, slate `#66727e` |
| `fogColor` | colour | The background's colour |
| `fogDensity` | 0–0.12 | 0 |
| `sunColor` | colour | Dusk `#ffc39e`, otherwise `#ffffff` |
| `ambientSkyColor` | colour | Dusk `#9fb4dc`, otherwise `#ffffff` |
| `ambientGroundColor` | colour | Warm `#c5a982`, otherwise `#c3c4c7` |
| `shadowSoftness` | 0–4 | 1 |
| `sunAzimuth` | −180–180 | About −33.69: the angle of X −4, Z 6 |
| `sunElevation` | 5–90 | About 51.3: 9 up for those |
| `sunIntensity` | 0–8 | 2 |
| `ambientIntensity` | 0–4 | 1.3 |
| `exposure` | 0.25–3 | 1 |
| `clouds`, `stars` | 0–1 | 0 |
| `cloudSeed` | whole, 0–9999 | 0 |
| `hdri.path` | the `path` of one of `hdris` | Required in `hdri` |
| `hdri.rotation` | −180–180 | 0. Turns the sky the way a larger `sunAzimuth` turns the sun |
| `hdri.intensity` | 0–4 | 1 |
| `hdri.background` | boolean | `true`: the sky is seen, not only its light |
| `hdri.blur` | 0–1 | 0 |
| `hdri.modelView` | boolean | `false`: it doesn't light the view of a single model |

[Rendering and lighting](../rendering-and-lighting.md) says what they do.

### Terrain and water

| Field | Range | |
| --- | --- | --- |
| `shape` | `rectangle`, `disc` | |
| `width`, `depth` | 0.25–50 | Along X and Z |
| `center` | `[x, z]`, each −100–100 | |
| terrain `thickness` | 0.05–5 | Down from Y 0 |
| terrain `topColor`, `sideColor` | colour | |
| terrain `hillHeight?` | 0–3 | 0 when missing: flat |
| terrain `hillScale?` | 0.5–20 | 5 when missing |
| terrain `hillSeed?` | whole, 0–9999 | 0 when missing |
| water `level` | −2–3 | Y |
| water `color`, `opacity` | colour, 0.2–1 | |

### Lights

| Field | Range | |
| --- | --- | --- |
| `id`, `name` | UUID, 1–80 characters | |
| `type` | `point`, `spot` | |
| `position` | each −100–100 | |
| `color` | colour | |
| `intensity` | 0–500 | Candela |
| `distance` | 0.25–100 | How far it reaches |
| `decay` | 1–2 | 2 is the inverse square |
| `castShadow` | boolean | |
| `enabled?` | boolean | `true` when missing |
| `target` | each −100–100 | Spot only: the point it aims at, not its own position |
| `angle` | 0.05–π/2 | Spot only: half the cone, in radians |
| `penumbra` | 0–1 | Spot only |

At most 4 lights that are on cast a shadow, and they need at most 12 shadow maps: 6 for a point light,
1 for a spot.

### Particles and effects

An emitter of `particles` has all of `id` (a UUID), `name` (1–80 characters), `preset` (`fireflies`, `dust`,
`embers`, `snow`), `center` (each −100–100), `bounds` (the size of its box, each 0.1–50), `count`
(1–1,000, at most 4,000 in the scene), `color`, `size` (0.01–0.5), `speed` (0–3 metres a second) and
`seed` (whole, 0–2,147,483,647).

One of `effects` plays an effect of one of the pack's sets:

| Field | Range | |
| --- | --- | --- |
| `set`, `effect` | | A set of `effectSets`, and one of its `effects` |
| `position` or `attach` | | Exactly one. `attach` has `to`, an object's ID, and `spot`, a node of its model whose name starts with `socket_` |
| `size?` | whole, 0–100,000 | Thousandths. 1,000 when missing |
| `seed?` | whole, 0–65,535 | 0 when missing |
| `amount?` | whole, 0–1,000 | Thousandths. 1,000 when missing |
| `tint?` | six hex digits | Without `#`. White when missing |
| `wind?` | `[x, y, z]` | Millimetres a second. No wind when missing |

### Postprocessing

`enabled` turns all of it on; it is `false` when missing.

| Field | Range | When missing |
| --- | --- | --- |
| `bloomStrength`, `bloomThreshold`, `bloomRadius` | 0–2, 0–3, 0–1 | 0.25, 1, 0.45 |
| `ambientOcclusion`, `aoRadius` | 0–2, 0.01–2 metres | 0.6, 0.25 |
| `vignette` | 0–1 | 0.18 |
| `saturation`, `contrast` | 0–2, 0.5–1.5 | 1, 1 |
| `depthOfField` | boolean | `false` |
| `focusDistance` | 0.1–200 metres | 10 |
| `aperture` | 0–1 | 0.35 |
| `maxBlur` | 0–40 pixels in a picture 1,080 high | 16 |

### Shots

A shot is a saved view: `id`, `name`, `width` and `height` in pixels, and `camera` with `position`,
`target`, `projection`, `fov` in degrees and `viewHeight?` in metres. CatKit rounds the two positions to
4 decimals and keeps `viewHeight` only with `orthographic`. Names are looked up ignoring case, so keep
them unique in a scene.

Its `film?` says what moves. A shot with one is at most 1,920 × 1,080.

| Field | Type | |
| --- | --- | --- |
| `seconds` | over 0, up to 30 | |
| `fps` | 10, 20, 30 or 60 | |
| `loop?` | boolean | |
| `orbit?` | −3,600–3,600 degrees | Turns the camera around the target. Not with `cameraKeys` |
| `cameraKeys?` | 2–100 | `at` in seconds, `position`, `target`, `fov?`. Each `at` is later than the one before, and none is after `seconds` |
| `objects?` | up to 200 | What moves: exactly one of `objectId` and `modelId` (every copy of it), with `clip`, the name of an animation in the GLB, or `path`, or both. A `path` has 2–200 positions, needs `objectId`, and is joined up with `closed` (from 3 positions). `turn` makes the object face along it |

### World and films

`world` has `sceneId`, `shotId` and `at`, a position: the scene and its shot that a model is drawn in,
standing there. Both must exist.

A film has `path`, `name`, `sceneId`, `shotId`, `seconds` and `createdAt`. Its scene and shot may be gone.

## Release records

One entry of `releaseHistory` for every release that was built. Releases themselves are files outside
the library, and [a pack can't be made from one](backup.md#release-zips).

| Field | Type | |
| --- | --- | --- |
| `version` | text | 1–4 numbers of 1–4 digits with dots between them, such as `1.10`. Each is in the list once |
| `createdAt` | time | |
| `fileName` | text | The zip's |
| `path?` | text | Where it was saved, an absolute path. Missing after a restore |
| `bytes`, `sha256` | | The zip's |
| `pieces` | list | What it held: `modelId`, `name`, `revisionId`, `versionNumber` (from 1), `revisionNote`, `collisionSummary?` in words, and `sha256` of the piece's GLB as released, which isn't the version's own file |

The models may be gone. After `1.9` comes `1.10`: the last number goes up by one.

## Removals

What an agent removes can come back. `removed/<uuid>.json` holds what `pack.json` lost, and the files stay
where they were.

| Field | Type | |
| --- | --- | --- |
| `id`, `at` | UUID, time | |
| `models`, `scenes`, `palettes`, `documents`, `skies` | lists of `{index, item}` | The item as it was, and its place in the pack's list |
| `references` | the same, with `modelId?` | The model it belonged to; missing for the pack's own |
| `captures` | the same, with `name?`, `sceneId?` and `cover?` | `item` is the path. The others are its entry in `captureNames` and `captureScenes`, and `true` if it was the cover |
| `pieces` | list | For each scene that stayed and had copies of a removed model: `sceneId`, `objects` (`{index, item}`), `groups` and `effects` that went with them, and `held`: the objects that were attached to a removed one, as they were |
| `captureScenes` | object | The entries of captures that stayed, of scenes that went |
| `world?`, `showcaseSceneId?` | | If they went with a scene |

All lists are there, also when they are empty. An `index` is the place in the list as it was before
the removal.

To put a removal back, go through each list in order. Skip an item whose ID, or path, is there again.
Insert the others at `index`, or at the end if the list is shorter now. Then

- put `objects`, `groups` and `effects` back into their scenes, effects at the end of their list, as they have no `index`, and give a held object its `attached` again
  if it has none now and its position, rotation and scale are as they were;
- leave out objects of models that are gone, links to objects that are gone, and an `hdri` that the pack no
  longer has;
- set `coverCapture`, `world` and `showcaseSceneId` only if the pack has none now.

Save `pack.json`, then delete the record. The latest `at` is undone first.

Some removals have no record. In the app, removing a model, a palette, a note, a scene, a reference or a
capture only edits `pack.json`, and its files stay. Removing a document or a sky there deletes its files.

## Files that pack.json doesn't name

| File | What | Can it be made again? |
| --- | --- | --- |
| `models/…/<revision id>.turnaround.png` | The version from several sides | Yes |
| `models/…/<revision id>.checked.fbx` and `.checked.json` | The version as FBX, and `{"glb":…,"converter":"flesh-fbx-2","fbx":…}` with the hashes of both files. If one doesn't match, `converter` is another, or the JSON isn't there, as in many older packs, make both again | Yes |
| `reviews/<model id>/<revision id>-<mode>-<view>.png` | What a reviewer saw. `<mode>` is `ready` or `blockout`; `<view>` is `review`, `contacts`, `expressions`, `portrait` or `playback`. `-<mode>-<n>.png` in older packs | It is evidence: keep it |
| `reviews/<model id>/<revision id>-view-<view>.png` | A picture of one view. `<view>` is 1–24 lower-case letters, such as `wireframe` | Yes |
| `checks/godot-<time>.json` | [The pack check's](../releases.md#godot-pack-check) report. `<time>` is its time with `-` for `:` and `.`. The last by name counts. Keep it as it is, or leave it | Yes |

## Older packs

Every pack has `schemaVersion` 1. Nothing is converted when a pack is read or saved: an older pack stays
as it is until something in it changes. The table says what to expect.

| In older packs | What CatKit does |
| --- | --- |
| Any field with a `?` is missing | Uses its default |
| `null` in `parentRevisionId`, `paletteId`, `jobId`, `threadId` or `turnId` of a version, an object's `groupId`, `showcaseSceneId` or `activeThreadId` | Reads it as missing |
| `.py` scripts and modules | Shows them. They don't run, and stay with their versions |
| `blendPath` | Keeps the file, and copies and exports it |
| `source` is `blender`, `tripo` or `meshy`; `tripo` | Shows them. New versions never have them |
| `threadId` and `turnId` of a version, `turnId` of a review, `acceptance.maxTriangles` | Keeps them. Nothing reads them |
| Reviews without `key` and `briefKey` | Shows them, and never uses the verdict again |
| Releases without `collisionSummary` | Doesn't compare the shapes |
| Effect files with the `format` `catkit-effects` | Reads them |
| `library.json` is missing | [Makes it](library.md#libraryjson) |

**The old chat.** `threads`, `activeThreadId`, `annotations` and `chatImages`, with the files in
`annotations/`, `chat-images/` and `chat-memory/<thread id>/`, are what a chat inside an older CatKit left. Treat all of it as
opaque: write it back as you read it, keep the files, and never add to it. The schema marks these fields, and the
other ones that nothing reads, with `"x-older": true`. One thread can have the pack's own ID.
[A restore](backup.md#restoring) changes it with the pack's.
