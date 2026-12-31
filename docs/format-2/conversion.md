# From format 1 to format 2

How a library of [format 1](../format/library.md) becomes one of [format 2](library.md). The old library is only read. The new one is a new folder, and the old one stays as it is.

[`fixtures/format-2/`](../../fixtures/format-2) shows the result for [the example of format 1](../../fixtures/format), but for the pack whose ID starts with `00000003`, which was never in format 1.
`node scripts/format-2/example.ts` writes it, with the conversion in [`scripts/format-2/convert.ts`](../../scripts/format-2/convert.ts). That one shows what the text means. It isn't made for large libraries.

## The run

1. Find the packs as format 1 says, without its locks: a `pack.json` is whole at any time. No other program should change the old library
   meanwhile. A pack whose `updatedAt` has changed at the end is converted again.
2. Check that the disk has room: for everything that is copied, or for what is written anew if the file system can share contents between files.
3. Make the new library in `<its folder>.partial`. If one is there from a run that broke off, delete it and start again.
4. Convert each pack: its files first, then `pack.json`. Copy a file with a reflink where the system has them (`FICLONE` on Linux, `clonefile` on macOS), and by contents where it doesn't. Never
   use a hard link: a change to one library would then be a change to both.
5. Check each pack: `pack.json` is [valid](pack.md#a-valid-pack), all its files are there, each copy has the size and hash of the original, and the numbers of models, versions, scenes, objects, captures and
   releases are the old ones less what the report names. Every model has the status it had.
6. Write `settings.json`, `converted.json` and, last, `library.json` with `"exampleMade":true`. Flush them, and rename the folder to its place.

A pack that can't be converted stops nothing: it isn't in the new library, and the report says why.

### The report

`converted.json` says what the new library does without. The app shows it once.

```json
{"from":1,"at":"2026-01-02T04:00:00.000Z","packs":[{"id":"00000001-0000-4000-8000-000000000001","name":"Every field","leftOut":["The reference Hinge: its file references/….png is gone."]}],"failed":[{"id":"…","problem":"pack.json isn't JSON."}]}
```

`packs` has only those with something in `leftOut`.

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
| `effectSets` | `reviews` is a list, each with the set's `version`. All files of `effects/versions/` go to `effects/<name>/`. In one with the `format` `catkit-effects`, that text becomes `particle-effects`, and the file, the set and its reviews get the new hash |
| `releaseHistory` | `releases`. `pieces` are `models`: `modelId`, `revisionId`, `versionNumber`, `revisionNote` and `collisionSummary` are `id`, `version`, `number`, `note` and `collision` |
| `world` | `scene`, `shot`, `at` |
| `threads`, `activeThreadId`, `annotations`, `chatImages` | Left behind, with their files |

### Models

| Format 1 | Format 2 |
| --- | --- |
| `revisions`, `selectedRevisionId` | `versions`, `current` |
| `status` | `ready` on versions. The selected version has it exactly if the status is `ready`. Another one has it if the last review of it with the mode `ready` has the verdict `ready` |
| `role`, `collision`, `provenance`, `triangleBudget`, `folder` | The same. `deliverable` is left out |
| `acceptance` | The same, without `maxTriangles` |
| `reviews` | `revisionId` and `referenceIds` are `version` and `references`. `key`, `briefKey` and `turnId` are left out, so an old verdict stays but isn't used again. One of a version that isn't there is left out |
| a version's `parentRevisionId` | `parent` |
| `scriptPath`, `scriptBase`, `modules`, `paletteId`, `referenceIds` | `script`: `type`, `base`, `modules` with the new versions, `palette`, `references`. Without `scriptBase`, `base` is `parent` if the version has one, and `empty` otherwise |
| `voxPath`, `blendPath` | `vox`, `blend` |
| `jobId`, `threadId`, `turnId`, `tripo` | Left behind |

### Scenes

| Format 1 | Format 2 |
| --- | --- |
| `camera` and `cameraTarget`, `cameraProjection`, `cameraFov`, `cameraViewHeight` | `camera`, with the old defaults: target `[0, 0.7, 0]`, `perspective`, 36 |
| any camera's `viewHeight` | Only with `orthographic`. If it is missing there, `2 · distance to the target · tan(fov / 2)`, rounded to 6 decimals |
| `background`, `ground`, `lighting`, `environment` | [`look`](#the-look) |
| `postprocessing` | `look.post`, with [the old defaults](../format/pack.md#postprocessing) for what is missing |
| `terrain.hillHeight`, `hillScale`, `hillSeed` | `terrain.hills`, only if the height is over 0; scale 5 and seed 0 when missing |
| an object's `modelId`, `groupId`, `rotation` | `model`, `group`, and degrees. `pose` goes if there is a `part` |
| a light's `enabled`, `angle` | `true` when missing; degrees |
| an effect's `attach`, `size`, `amount`, `tint`, `wind` | `attached`; divided by 1,000; with `#`; divided by 1,000. When missing: 1, 1, `#ffffff`, `[0, 0, 0]`, and `seed` 0 |
| a film's `objectId`, `modelId`, `orbit` | `object`, `model`; an `orbit` of 0 is left out |

#### The look

First resolve what the scene looks like, with [the defaults of format 1](../format/pack.md#environment), then save all of it:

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
| `reviews/<model id>/<version id>-<mode>-<view>.png` | `reviews/<version id>/<mode>-<view>.webp`, for the modes `ready` and `blockout`. `<view>` is a number in older ones. The picture becomes a WebP: lossless, or lossy at a quality of 90, which is about 20 times smaller and can't be told apart by eye |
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

## Backups

A backup of format 1 has a `catkit-backup.json`. [Its rules](../format/backup.md#restoring) say what to refuse. Then convert the pack in it the same way, leave out also [what a
restore leaves out](../format/backup.md#what-is-left-out-of-a-restored-pack), and go on with the [last steps of restoring](backup.md#restoring). The files under `.png` of reviews become WebP here too.
