# From format 1 to format 2

How a library of the older format 1 becomes one of [format 2](library.md). The old library is only read. The new one is a new folder, and the old one stays as it is.

[`fixtures/format-2/`](../../fixtures/format-2) shows the result for [an example of format 1](../../fixtures/format), but for the packs whose IDs start with `00000003` and `00000004`, which were never in format 1.

## The run

1. Find the packs as format 1 says, without its locks: a `pack.json` is whole at any time. No other program should change the old library
   meanwhile. A pack whose `updatedAt` has changed at the end is converted again.
2. Check that the disk has room: for everything that is copied, or for what is written anew if the file system can share contents between files.
3. Make the new library in `<its folder>.partial`. If one is there from a run that broke off, delete it and start again.
4. Convert each pack: its files first, then `pack.json`. Copy a file with a reflink where the system has them (`FICLONE` on Linux, `clonefile` on macOS), and by contents where it doesn't. Never
   use a hard link: a change to one library would then be a change to both. Several packs can be converted at once.
5. Check each pack: `pack.json` is [valid](pack.md#a-valid-pack), all its files are there, each file that was copied by contents has the size and hash of the original, and the numbers of models, versions, scenes, objects, captures and
   releases are the old ones less what the report names. Every model has the status it had. A reflink shares the contents of the original, so there is nothing in it to compare.
6. Write `settings.json`, `converted.json` and, last, `library.json` with `"exampleMade":true`. Flush them, and rename the folder to its place.

[`library convert`](../contract-2/operations.md#before-and-during-a-conversion) can say beforehand how much there is, and which pack it is at.

A pack that can't be converted stops nothing: it isn't in the new library, and the report says why.

**Every pack keeps its name**, also when several old ones have the same. Copies of one pack often do, and [stand behind it](#sorting) then. Only [a library in use](#into-a-library-in-use) can make another name necessary.

### Into a library in use

Somebody may have made packs here before they bring their old ones. So a library of format 2 that is there already gets the packs that it doesn't have, and nothing else in it changes:

- A pack whose ID is in `packs/` stays as it is, even if the old one is newer. The answer has it in `already`, with the name it has in the new library, and nothing of it is copied. That is so when the old `pack.json` is damaged too.
- A pack whose name one of the packs already here has, ignoring case, comes as `Market (2)`, or the next number that is free, and `leftOut` says so in words.
- `settings.json` comes only if there is none, and so does each file of `deleted/`, by its name. `library.json` stays. `converted.json` is written anew, with what this conversion did and nothing of an earlier one. A conversion that finds nothing to bring, and no pack that fails, leaves it as it is.
- Steps 1 to 5 are the same, in `<its folder>.partial`. Then the engine's lock is taken: a running engine ends first, [as after an update](../contract-2/README.md#the-engine). Each finished pack is moved into `packs/` by a rename. A run that broke off there has whole packs only, and the next one brings the rest.

When the person chooses to leave the packs where they are, the window writes `converted.json` with nothing in `packs` and `failed`. From then on nobody is told that [packs are waiting](../contract-2/README.md#folders-and-variables). They can still be brought later.

### Pack by pack

Nobody waits for a conversion. The window [starts one](../contract-2/window.md#packs-that-are-still-coming) that goes on behind what the person does. When it opens the default library, and that has neither `converted.json` nor `coming.json`, it looks for an older one. If the disk can share the files, it brings the packs without asking. Otherwise it asks once. A library that `AUTOMODEL_LIBRARY` names is never filled by itself. All packs are listed from the first moment, and each comes by itself. The result is the same, but for this:

- The library is there from the start: `library.json` and `settings.json` are written first, then `coming.json`, and the files of `deleted/` come last.
- **`coming.json` is the plan**, made from every old `pack.json` before the first pack comes. So [the sorting](#sorting) doesn't depend on who comes first.

```json
{"from":"/example/old-library","at":"2026-01-02T04:00:00.000Z","packs":[{"id":"00000002-0000-4000-8000-000000000001","project":"p0123456789ab"}],"leftOut":[],"failed":[]}
```

| Field | |
| --- | --- |
| `from` | The old folder with `packs/` in it, as a full path |
| `at` | When it began |
| `packs` | Those still to come: `id`, and `project?` or `olderOf?` as their `pack.json` will have it. A pack that is sorted before it comes has its new place here. `name?` is there if it gets [another](#into-a-library-in-use) than it had |
| `leftOut` | What those that came do without, as in `packs` of [the report](#the-report) |
| `failed` | As in the report |
| `report?` | The rest of what the person is told at the end, as [there](#the-report) |
| `shares?` | `true` when the copies share their contents with the old files |

- **A pack is made in `work/` and moved into `packs/` by a rename**, and then it leaves `packs` here. One that is in both places has come. A half-made one is deleted, and made again.
- A pack comes as it is in the old library at that moment, also if it has changed since the plan. One that is gone there is `failed`.
- **If the old folder can't be reached or the disk is full, the rest waits.** No pack is `failed` for that.
- When none is left, `converted.json` is written, with `report`, and then `coming.json` is deleted. If both are there, only the deleting is left to do.
- **The rest comes while a window or an MCP server is connected.** A command of the shell brings the pack that it needs and no other, but for `library convert`, which brings all. No engine stays only for this: when the last caller goes, it ends, and a later one goes on.
- `library convert` with the same folder brings all that is left, those that failed again too. Its answer is the report then, so none is kept. Meanwhile, another folder is `conflict`.

### Sorting

At its end, a conversion sorts the packs that it brought, as one [`pack sort`](../contract-2/operations.md#projects-and-older-copies) that can be taken back. Packs that were there before keep their place.

1. [Older copies](pack.md#projects-and-older-copies): each new pack goes behind the one it is a copy of, or in front of its copies, also when the other was there before.
2. Projects, for new packs in front without one: the part of the name before the first `:`, `/`, ` - `, ` – `, ` — ` or ` • `, without spaces around it. If the person's list has a project of that name, ignoring case, the pack goes there. If two or more of these packs share it, a project is made of it.
3. Projects by the first two words, for those that still have none. Names are split at spaces and hyphens, and capitals don't matter.
   - A pack whose name begins with all words of a project's name goes there, if those are two or more. That goes for the person's list and for the projects of step 2. The longest such name counts.
   - If three or more of the rest share the first two words, and at least one of them has a hyphen between the two, without spaces, a project is made of them: `harbour-crane`, `harbour-crane-hooks` and `Harbour Crane at night` are `Harbour Crane`. It gets the spelling of a pack whose whole name is these two words with a space between, or else both words with a capital first letter. If no hyphen were needed, three packs such as `Build and Play` would be a project `Build and`.

Nothing else is guessed. All other packs stay without `project`, and the person or an agent sorts them, many in one call.

### The report

`converted.json` says what the new library does without. The window tells the person once about packs that couldn't come.

```json
{"from":1,"at":"2026-01-02T04:00:00.000Z","packs":[{"id":"00000001-0000-4000-8000-000000000001","name":"Every field","leftOut":["The reference Hinge: its file references/….png is gone."]}],"failed":[{"id":"…","problem":"pack.json isn't JSON."}]}
```

`packs` has only those with something in `leftOut`.

`report?` is there after a conversion [pack by pack](#pack-by-pack), until the person has seen what came of it. It has the other fields of [the answer of `library convert`](../contract-2/operations.md#commands-that-arent-operations): `packs`, how many came, and `already?`, `projects?`, `older?` and `sort?`. Without it there is nothing left to show.

## In general

- A field that is `null`, empty text where format 2 has a `?`, `false` where only `true` is saved, or an empty list or object with a `?`, is left out. Fields that format 1 doesn't describe are dropped.
- A colour becomes lower case. Radians become degrees, rounded to 6 decimals. Other numbers stay as they are.
- IDs stay. Where something had none, or one that isn't an ID of format 2, it gets **a made ID**, which is the same in every run: take the first 32 hex digits of the hash of a text, put `8` in the place of the 13th, replace the 17th by
  `8`, `9`, `a` or `b`, keeping its lower two bits, and set the dashes as in a UUID. The text is the pack's ID, a space, and:

| For | The text |
| --- | --- |
| A sky | `sky <path>` |
| A capture or film whose file isn't named by an ID | `capture <path>`, `film <path>` |
| An object, a group or a shot | `object <scene id> <old id>`, and `group`, `shot` |
| A palette | `palette <old id>` |
| An effect in a scene | `effect <scene id> <its place in the list, from 0>` |
| An effect in a removal | `effect <scene id> <removal id> <its place in that list, from 0>` |

Whatever names the item gets the same new ID.

## pack.json

| Format 1 | Format 2 |
| --- | --- |
| `schemaVersion`, `id` | `format`. The folder keeps its name |
| `sample`, `favorite`, `noTextures` | `example`, `favorite`, `noTextures` |
| `styleNotes` | `style` |
| `workCheckpoint` | `checkpoint` |
| `license`, `releaseNotes`, `keepPartNames`, `releaseFbx`, `showcaseSceneId` | `release`: `license`, `notes`, `keepPartNames`, `fbx`, `scene`. The scene only if it is there |
| `captures`, `captureNames`, `captureScenes`, `coverCapture` | `captures` with `id` from the file's name, `name` and `scene`; `cover` if that capture is there. A scene that a removal took from `captureScenes` is put back |
| `films` | The same, with `id` and `type` from the file's name |
| `references`, and those of each model | One list: the pack's, then each model's with `model`. The file becomes `references/<id>.<type>` |
| `documents` | `kind` and `pageCount` are `type` and `pages`. The files stay where they are |
| `hdris` | `skies`, with the file's `sha256`. The file becomes `skies/<id>.<type>`. The preview is left behind |
| `modules` | `type` and `version`. All files of `modules/` get names of 16 digits |
| `effectSets` | `reviews` is a list, each with the set's `version`. All files of `effects/versions/` go to `effects/<name>/`. Where the file's `format` isn't `particle-effects`, it becomes that, and the file, the set and its reviews get the new hash |
| `releaseHistory` | `releases`. `pieces` are `models`: `modelId`, `revisionId`, `versionNumber`, `revisionNote` and `collisionSummary` are `id`, `version`, `number`, `note` and `collision` |
| `world` | `scene`, `shot`, `at` |
| `threads`, `activeThreadId`, `annotations`, `chatImages` | Left behind, with their files |

### Models

| Format 1 | Format 2 |
| --- | --- |
| `revisions`, `selectedRevisionId` | `versions`, `current` |
| `status` | `ready` on versions. The selected version has it exactly if the status is `ready`. Another one has it if the last review of it with the mode `ready` has the verdict `ready` |
| `role`, `collision`, `provenance`, `triangleBudget`, `folder` | The same. `deliverable` is left out |
| `acceptance` | Without `maxTriangles`, and [turned](#acceptance) |
| `reviews` | `revisionId` and `referenceIds` are `version` and `references`. `key`, `briefKey` and `turnId` are left out, so an old verdict stays but isn't used again. One of a version that isn't there is left out |
| a version's `parentRevisionId` | `parent` |
| `scriptPath`, `scriptBase`, `modules`, `paletteId`, `referenceIds` | `script`: `type`, `base`, `modules` with the new versions, `palette`, `references`. Without `scriptBase`, `base` is `parent` if the version has one, and `empty` otherwise |
| `voxPath`, `blendPath` | `vox`, `blend` |
| `jobId`, `threadId`, `turnId`, `tripo` | Left behind |

#### Acceptance

Format 1 has Z up there, with the front at −Y. Format 2 has Y up and the front at +Z, as everywhere.

| Format 2 | From |
| --- | --- |
| `size` | The same: `width`, `depth` and `height` |
| `grid` | `x`; `y` is the old `z`, and `z` the old `y` |
| `pivot` | `x`; `y` is the old `z`, and `z` the old `y` with `min` and `max` swapped |
| `edges` | `xMin`, `xMax`; `zMin` is the old `yMax`, and `zMax` the old `yMin` |

### Scenes

| Format 1 | Format 2 |
| --- | --- |
| `camera` and `cameraTarget`, `cameraProjection`, `cameraFov`, `cameraViewHeight` | `camera`, with the old defaults: target `[0, 0.7, 0]`, `perspective`, 36 |
| any camera's `viewHeight` | Only with `orthographic`. If it is missing there, `2 · distance to the target · tan(fov / 2)`, rounded to 6 decimals |
| `background`, `ground`, `lighting`, `environment` | [`look`](#the-look) |
| `postprocessing` | `look.post`, with [the old defaults](#the-defaults-of-format-1) for what is missing |
| `terrain.hillHeight`, `hillScale`, `hillSeed` | `terrain.hills`, only if the height is over 0; scale 5 and seed 0 when missing |
| an object's `modelId`, `groupId`, `rotation` | `model`, `group`, and degrees. `pose` goes if there is a `part` |
| a light's `enabled`, `angle` | `true` when missing; degrees |
| an effect's `attach`, `size`, `amount`, `tint`, `wind` | `attached`; divided by 1,000; with `#`; divided by 1,000. When missing: 1, 1, `#ffffff`, `[0, 0, 0]`, and `seed` 0 |
| a film's `objectId`, `modelId`, `orbit` | `object`, `model`; an `orbit` of 0 is left out |

#### The look

First resolve what the scene looks like, with [its defaults](#the-defaults-of-format-1), then save all of it. One scene gets another look: an **untouched** one, with no objects, `terrain`, `water`, `lights`, `particles`, `effects`, `environment` or `postprocessing`, that still has the `cream`, `plain` and `studio` of every new scene in format 1. It gets [the `studio` of a new scene](../contract-2/operations.md), as nobody chose the other. All others keep theirs:

| Format 2 | From |
| --- | --- |
| `background` | `backgroundColor` |
| `gradient` | Only if `skyTopColor` or `skyHorizonColor` is in the file, or `clouds` or `stars` is over 0. Then `top` and `horizon` are the resolved colours. |
| `sky` | `hdri`: `id` for `path`, `visible` for `background`, `lightsModels` for `modelView`; 0, 1, `true`, 0 and `false` when missing |
| `floor` | `show` is `ground`, `color` is `groundColor` |
| `fog` | `fogColor`, `fogDensity` |
| `sun` | `sunAzimuth`, `sunElevation`, `sunColor`, `sunIntensity`, `shadowSoftness`. The default angles are −33.690068 and 51.297119 |
| `ambient`, `exposure` | `ambientSkyColor`, `ambientGroundColor`, `ambientIntensity`; `exposure` |

## Other files

| Format 1 | Format 2 |
| --- | --- |
| `reviews/<model id>/<version id>-<mode>-<view>.png` | `reviews/<version id>/<mode>-<view>.png`, the same file, for the modes `ready` and `blockout`. `<view>` is a number in older ones |
| `reviews/<model id>/<version id>-view-<view>.png` | Left behind |
| `remarks/<id>.json` | `view` has `id`, `name` and `version`; `picks` have `model`, `name` and `object`; `pointsAt` has `object`. `readBy` is left out, and `picture` is there only as `true` |
| `remarks/<id>.png` | The same |
| `removed/<id>.json` | [Below](#removals) |
| turnarounds, FBX copies, `effects/<set>.fx.json`, `checks/`, `annotations/`, `chat-images/`, `chat-memory/`, and any file that nothing above names | Left behind |
| `settings.json`, `profile.json` | `settings.json`: `review`, with `agent` for `model`, and `profile` |
| `deleted-packs/` | `deleted/`, as they are: [backups of format 1](#backups), under their names |
| `thumbnails/`, `jobs/`, `claims.json`, waiting reviews | Left behind |

A **reference, capture or film whose file is gone** is left out and named in the report. Any other file that is missing makes the pack fail.

### Removals

One list of `items`, in this order: palettes, the pack's references, documents, skies, models, each followed by its own references, scenes, captures, and then for each scene of `pieces` its groups, objects and effects. `index` stays where there was one. A model's references get the
number of references the pack has now, and groups and effects of `pieces` the number their scene has. `held` becomes `links`. `cover` is the capture with `cover`, and `showcaseSceneId` is `releaseScene`. A removal without any item left is left out.

## The defaults of format 1

What counts where a scene's `environment` lacks a field:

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

And its `postprocessing`. `enabled` turns all of it on; it is `false` when missing.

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

## Backups

A backup of format 1 is a zip whose list says version 1. [What is refused](backup.md#restoring) is the same. Then convert the pack in it the same way, and go on with the [last steps of restoring](backup.md#restoring).
These can't be saved again, so they are left out and named, and the rest is restored: an `acceptance`, review, shot, film or `world` that isn't as it should be, an object's `attached` that names nothing in the scene or closes a circle, and an effect in a scene that no effect set has.
