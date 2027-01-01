# A pack, format 2

A pack is a folder of [the library](library.md), `packs/<pack id>/`, with one file that says what it holds, `pack.json`, and the files that it names.
[`pack.schema.json`](pack.schema.json) is the JSON Schema (draft 7) of `pack.json`. This page says what the schema can't.
[The general rules](library.md) hold here: no `null`, lists that are always there, metres and degrees, IDs, times and colours.

## The folder

No file's path is written in `pack.json`. It follows from the IDs.

| Path | What |
| --- | --- |
| `pack.json` | Everything below |
| `models/<model id>/<version id>.glb` | A version of a model |
| the same with `.ts` or `.py` | Its script, by `script.type` |
| the same with `.vox`, `.blend` | Its voxels and its Blender file, if `vox` or `blend` is there |
| `modules/<name>/<version>.<type>` | A version of a script module: the current one, those that versions of models ran with, and older ones |
| `effects/<name>/<version>.fx.json` | A version of an effect set, the current one and older ones |
| `references/<reference id>.<type>` | A reference, a model's too |
| `documents/<document id>/source.<type>` | A document |
| `documents/<document id>/text.json` | Its text: a list with one string for each page, if it has `pages` |
| `documents/<document id>/pages/<n>.webp` | The pages of a PDF with `pages` as pictures, from 1, at most 1,600 pixels on the longer side |
| `skies/<sky id>.<type>` | An environment map |
| `captures/<capture id>.png` | A picture of a scene |
| `films/<film id>.<type>` | A film of a shot |
| `reviews/<version id>/<mode>-<view>.png` or `.webp` | What a reviewer saw of a version. Kept as evidence. A picture that is there as both counts once. `<mode>` is `ready` or `blockout`, `<view>` 1–24 lower-case letters and digits, such as `contacts` |
| `remarks/<remark id>.json`, `.png` | [Remarks](remarks.md) |
| `states/<state id>.json` | [A state of the pack](#states) that was kept |
| `removed/<removal id>.json` | [What was removed](#removals), so that it can come back |

Only the pictures of reviews and those of remarks may be missing. Ignore files you don't know, and keep them.

What can be made again isn't in the pack but in the engine's [cache](library.md#the-folder): thumbnails, turnarounds, FBX copies, previews of skies, pictures of single views, reports of checks.

### Limits

Checked when a file is added.

| File | Limit |
| --- | --- |
| GLB | 80 MB, glTF 2.0, nothing outside the file, nodes at most 1,000 deep and never in a ring, at most 50 million vertices and triangle corners drawn |
| Script | 1 MB |
| VOX | 64 MB, starts with `VOX ` |
| Reference | 15 MB, PNG, JPEG or WebP |
| Capture, remark's picture | 30 MB, PNG |
| Film | 200 MB, 30 seconds, WebM or GIF |
| Module | 40,000 characters |
| Markdown | 5 MB |
| PDF | 200 MB, and `%PDF-` in its first 1,024 bytes; 500 pages, if it has `pages` |
| Sky | 64 MB, HDR or EXR |

### Names that work everywhere

The name of a module or an effect set, each part of a model's `folder`, and each part of a path in a zip must not

- be empty, end in a dot or a space, or have one of `<>:"/\|?*` or a character below U+0020;
- be a device on Windows, in any case, alone or before a dot, with or without spaces between:
  `con`, `prn`, `aux`, `nul`, `conin$`, `conout$`, and `com` or `lpt` with one of `1`–`9`, `¹`, `²`, `³`.

### Slugs

For names of zips. Take the name in Unicode form NFKD, in lower case. Replace each run of anything but `a`–`z` and `0`–`9` with one `-`. Drop one `-` at each end. Keep the first 80 characters. If
nothing is left, it is `pack`. If Windows keeps the name for a device, add `-pack`. `Café № 2` is `cafe-no-2`.

## Reading

| `pack.json` | |
| --- | --- |
| isn't JSON, or has no `format` that is an integer | Damaged |
| has a `format` over 2 | Of a newer version. Leave it |
| has the `format` 2 and isn't [valid](#a-valid-pack) | Damaged. Say what is wrong and where |

### A valid pack

The same check runs on reading, before every save, on a backup, on a restore and after a conversion. A save that would break it fails and says why.
`pack.json` fits the schema, and

- IDs are unique in each list, and so are the names of modules and of effect sets, the names of effects in a set, the `version` of releases, and the names of a palette's colours, ignoring case;
- a model with versions has a `current` that is one of them, and one without has none. A version's `parent` is an earlier version of the model. A review's `version` is one of the model's;
- it has `project` or `olderOf`, not both, and `olderOf` isn't its own ID;
- a reference's `model` is there, and so are the pack's `cover`, `leadReference`, each of `leadModels`, `release.scene`, and `world.scene` with `world.shot` in it;
- in each scene, an object's `model` and `group` are there, `attached.to` is another object, following these links never leads back to the same object, and no object has both `part` and `pose`;
- a scene's effect names an effect of one of the sets, and its `attached.to` is an object of the scene. The `look.sky` is one of the pack's `skies`;
- a scene has at most 4 enabled lights that cast shadows, with at most 12 shadow maps: 6 for a point light, 1 for a spot. Its emitters have at most 4,000 particles in all;
- a shot with a film is at most 1,920 × 1,080. Its film has `orbit` or `cameraKeys`, not both. Each key's `at` is later than the one before, and none is after `seconds`. A closed `path` has at least 3 points;
- an effect review with the verdict `ready` has no `defects`, and one with `revise` has some.

Everything else that names something may name what is gone: a capture's and a film's scene and shot, a version's palette and references, a review's references, what a film moves, and releases.
Whether another version of a model has the clip, node or spot that a scene names isn't checked either. Drawn, an object without its clip is at rest, an attached one stays in its place, an
effect without its spot isn't there, and an object without its `part` is an error that names the object.

## Writing

Write compact JSON with `{"format":2,` first. Keep the order of the other fields and [those you don't know](library.md#fields-nobody-knows), and numbers at the full precision of a double. `updatedAt` becomes the time of the save, except when only `favorite`, `cover`, `project` or `olderOf` changes.

### What a change takes along

| When | What else changes |
| --- | --- |
| A version is added | It is the last of `versions` and the `current` one |
| A `ready` review is added | The version gets `ready` if the verdict is `ready`, and loses it otherwise. Only the model's last 4 reviews stay |
| An approval is taken away | The version loses `ready`. A review with `revise` is added, or the approving reviews of that version go: one that stays as the last would [count again](../contract-2/operations.md#reviews) |
| A reference is removed, also with its model | `leadReference` goes if it names it |
| A model is removed | Its references go. It leaves `leadModels`, which goes when nothing is left in it. Its objects go from every scene, and with each what goes with an object |
| An object is removed | Effects attached to it go, and the `attached` of objects that hung from it. A group without objects goes |
| A scene is removed | `world` and `release.scene` go if they name it |
| A shot is removed | `world` goes if it names it |
| A capture is removed | `cover` goes if it names it |
| An effect set changes | Reviews of its effects stay and count for the version they name. An effect that a scene uses can't be removed, nor can a sky |
| A release is built again under the same `version` | The older entry goes, and the new one is last |

Files of versions, modules and effects never go while the pack is there.

## pack.json

A field with a `?` can be missing.

| Field | Type | |
| --- | --- | --- |
| `format` | `2` | |
| `name` | text | Not empty |
| `createdAt`, `updatedAt` | time | |
| `example?` | `true` | The example pack that the app makes |
| `favorite?` | `true` | Listed first |
| `project?` | text | [The project it is in](#projects-and-older-copies), by its ID, or `none` |
| `olderOf?` | ID | [The pack that it is an older copy of](#projects-and-older-copies). Not together with `project` |
| `cover?` | ID | The chosen capture. Without one, the window prefers the last capture of a scene that still has objects, then a model with a current version, then the last capture. That model is the first of `leadModels`, or else of `models`, where those that are only for scenes come last |
| `leadReference?` | ID | The reference that shows best how the pack should look, also one of a model. The window shows it large, or the newest wide one when missing |
| `leadModels?` | list of 1–8 IDs, each once | The models that show it best, in this order. The window shows them, or approved ones that it picks when missing. One without a version is passed over there and keeps its place |
| `style` | text | How the pack should look. May be empty |
| `triangleBudget?` | 1–1,000,000 | The most triangles of a model without its own. 25,000 when missing |
| `noTextures?` | `true` | The pack's models use plain colours only |
| `world?` | object | `scene`, `shot` and `at`, a position: the scene and its shot that a model is drawn in, standing there |
| `checkpoint?` | object | Where the work stood: `objective`, `completed` (up to 12), `next` (up to 8), `issues` (up to 8), each entry 1–1,200 characters, and `updatedAt` |
| `release?` | object | What the next release is made with: `license?`, a licence's name or whole text; `notes?`, the start of its README; `keepPartNames?`, `true`; `fbx?`, `false` for a release without FBX files; `scene?`, the scene it shows, or the first |
| `palettes` | up to 16 | [Palettes](#palettes) |
| `notes` | up to 24 | `id`, `title` (1–120 characters), `text` (1–1,200), `updatedAt` |
| `modules` | up to 256 | [Modules](#modules) |
| `effectSets` | list | [Effect sets](#effect-sets) |
| `references` | list | [References](#references), the pack's and its models' |
| `documents` | list | [Documents](#documents) |
| `skies` | list | [Skies](#skies) |
| `models` | list | [Models](#models) |
| `scenes` | list | [Scenes](#scenes) |
| `captures` | list, oldest first | `id`, `name?`, `scene?` and `shot?`, what it shows, and `createdAt?`, missing in converted packs |
| `films` | list, oldest first | `id`, `name`, `type` (`webm`, `gif`), `scene`, `shot`, `seconds`, `createdAt` |
| `releases` | list, oldest first | [Releases](#releases) |

The smallest pack:

```json
{"format":2,"name":"Garden","createdAt":"2026-01-02T03:04:05.678Z","updatedAt":"2026-01-02T03:04:05.678Z","style":"","palettes":[],"notes":[],"modules":[],"effectSets":[],"references":[],"documents":[],"skies":[],"models":[],"scenes":[],"captures":[],"films":[],"releases":[]}
```

## Projects and older copies

`project` is the ID of a project in the list that a person's Auto tools share, 1–64 letters, digits, `_` and `-`. The library has no names of projects. `none` says that somebody chose No project. Without the field nobody has decided yet, and
so it counts, too, when the list has no project of that ID. The ID stays in the file then: the list may be on another computer.

Somebody may copy a whole pack to keep a state of it. `olderOf` puts such a copy behind the living pack, whose ID it has: lists show that one alone, with the number of its copies, and the copies follow its project.
It always names the pack in front, never one that has `olderOf` itself. A reader that finds such a one, or none of that ID, shows the pack by itself; a writer mends it with the next sort.

**What stands behind what** is found by what is in the packs, not by their names. The order is: the higher `version` of the last release, which is the one with the latest `createdAt`, number by number; then more versions of models; then the later `updatedAt`; then the lower ID.
A pack goes behind another if

- both have the same `createdAt`,
- the other is the first of all such packs in this order,
- each version of its models is in the other too, by ID, and there is at least one, and
- it has a release, or all of the other's models.

So a copy that went its own way stands by itself, and somebody can still put it behind.

- This is looked for when a pack comes into the library, [converted](conversion.md#sorting) or [restored](backup.md#restoring), and never among the packs that are there. A pack in front that isn't the first in this order was put there by somebody, and stays in front.
- When the pack in front is deleted, the first of those behind it takes its place and its project, and the others stand behind that one.

## Models

| Field | Type | |
| --- | --- | --- |
| `id`, `name` | | Names can repeat |
| `brief` | text | What it should be. May be empty |
| `tags` | list of text | Without spaces around them, each once |
| `versions` | list | [Versions](#versions), in the order they were added |
| `current?` | ID | The version in use |
| `folder?` | text, up to 240 | Where lists and a release put it: names joined with `/`, such as `props/market`. Each has 1–80 letters, digits, spaces, `_`, `.` or `-`, and [works everywhere](#names-that-work-everywhere) |
| `role?` | `scene-support` | It is only for scenes, and left out of a release's models |
| `collision?` | `box`, `convex`, `trimesh`, `none` | Its shape in a release. When missing, [the shape that fits](../contract-2/releases.md#collision) |
| `provenance?` | object | `author?`, `license?`, `sourceUrl?` |
| `triangleBudget?` | 1–1,000,000 | The pack's when missing |
| `acceptance?` | object | [What it must meet](#acceptance) |
| `reviews` | up to 4 | [Reviews](#reviews), oldest first |

**A model's status isn't saved.** It is `planned` while it has no versions, `ready` when the current version has `ready`, and `in-progress` otherwise.

### Versions

A version never changes, but for `ready`, and never goes while its model stays, but for a model that is [planned again](#states). People see it by its number, which is its place in `versions`, counted from 1.

| Field | Type | |
| --- | --- | --- |
| `id` | ID | |
| `parent?` | ID | The version that it was made from |
| `source` | text | `flesh`: a script. `import`: a file. `sample`: one that comes with Automodel. `blender`, `tripo`, `meshy`: from older packs, never for new versions |
| `note` | text | What changed. May be empty |
| `createdAt` | time | |
| `ready?` | `true` | A review approved it. When the person approves it in the window, that is a review too, with the reviewer `The person, by hand`. In converted packs it can be there without a review |
| `script?` | object | `type`, `ts` or `py`; `base`, `empty` if the script makes the whole model or `parent` if it starts from that version; `modules?`, the version of each module it ran with, by name; `palette?`, an ID; `references?`, up to 4 IDs. With the `source` `import` it is what the caller said made the file, and the engine never ran it. `py` scripts and modules come from older packs, are shown, and don't run |
| `vox?`, `blend?` | `true` | [Its files](#the-folder) |
| `polyhaven?` | list, up to 16 | [Poly Haven assets](#poly-haven) in it |
| `job?` | text | The engine's own: which piece of work saved it |

### Acceptance

What a builder declared that a model must meet. Every field can be missing. Its axes are the GLB's and those of model scripts: Y up, the front at +Z. Width is along X, height along Y, depth along Z.

| Field | Type | |
| --- | --- | --- |
| `maxMaterials` | integer from 1 | |
| `size` | `width?`, `height?`, `depth?`, `tolerance?` 0.01–1 | The bounds, along X, Y and Z. The tolerance is a fraction, 0.1 when missing |
| `requiredParts` | up to 40 part names | Parts that must be there |
| `mustTouch`, `mustNotIntersect`, `allowedGaps` | up to 40 pairs of part names | |
| `inwardParts`, `separateParts` | up to 40 part names | Parts whose faces point inwards, and parts that stand apart, on purpose |
| `voxelSize` | 0.001–10 | Metres a voxel |
| `edges` | `xMin?`, `xMax?`, `zMin?`, `zMax?`, names | The sides of a ground tile. Those of one name match across the pack |
| `grid` | `x?`, `y?`, `z?`, over 0 and up to 100 | Metres a cell, along each axis that must tile |
| `skeleton` | `humanoid` | |
| `pivot` | `x`, `y`, `z`: `min`, `center`, `max` or `any`; `reason`, 1–200 characters | The point of the bounds that is at the origin, when it isn't the bottom centre. With `edges` it is always `center`, `any`, `center`, and the reason is `Tile centre at level zero` |

A part name has 1–120 characters. It is a node's name in the GLB, ignoring case and an ending such as `.001`. A `*` at its end stands for any ending.

### Reviews

| Field | Type | |
| --- | --- | --- |
| `mode` | `ready`, `blockout` | A finished model, or its first shapes |
| `version` | ID | The one that was judged |
| `verdict` | `ready`, `revise` | |
| `defects` | list of text | What to fix |
| `face?` | object | A character's face: a line for each of `forehead`, `brow`, `hairline`, `eyes`, `nose`, `mouth`, `ears` and `neckSeam` |
| `reviewer` | text | Who judged, in words |
| `at` | time | |
| `references?` | list of IDs | What the reviewer saw beside the model |
| `key?`, `briefKey?` | text | The engine's own: it uses a verdict again when they are the same. It fills them in for every review, one from the window too |

## References

`id`, `name` (up to 120 characters), `note`, what it is for, `type` (`png`, `jpg`, `webp`), `model?`, the model it is for, or the whole pack, `createdAt`, and `polyhaven?`, the texture it is a map of.

### Poly Haven

`id`, `name`, `type` (`textures`, `hdris` or `models`), `url`, `authors` (a list of names), `license` (always `CC0-1.0`) and `resolution`, such as `1k`.

## Documents

`id`, `name`, the file's when it was added, `note`, `type` (`md`, `pdf`), `pages?`, the length of the list in `text.json`, and `createdAt`.

Markdown always has `pages`. **A PDF without `pages` is kept as a file alone**: there is only its `source.pdf`, neither `text.json` nor pictures, and whoever wants to read it opens that file. Automodel adds PDFs this way. Those with `pages` come from packs of format 1, and stay as they are.

A PDF's page without text is an empty string. Markdown is cut into pages of up to 8,000 characters, at a heading, a blank line or a line end if one is in the second half of the page.
Joined, the pages are exactly the file's text.

## Skies

| Field | Type | |
| --- | --- | --- |
| `id`, `name`, `type` | | `type` is `hdr` or `exr` |
| `sha256`, `bytes`, `width`, `height` | | The file's hash and size, and the map's pixels. A map that the pack already has, by its hash, isn't added again |
| `scale` | number over 0 | What to multiply the file's radiance by. It brings each map to the brightness of the default light |
| `sun?` | object | The sun in the map: `azimuth`, `elevation`, `color`, and `intensity` as a scene's sun has it |
| `provenance?`, `polyhaven?`, `createdAt` | | |

## Modules

`name`, `type` (`ts`, `py`), `version`, the current one, `updatedAt`, and `copiedFrom?`, such as `<pack> / <name>`. A name matches `^[a-z][a-z0-9_]{0,47}$`, isn't `flesh`, `pack` or `model`, and [works
everywhere](#names-that-work-everywhere).

## Effect sets

`name`, which matches `^[a-z][a-z0-9_]{0,63}$` and works everywhere, `version`, the current one, `effects`, the names in the file, in its order, and `reviews`: the last one of each effect, with `effect`, `version`, `verdict`, `defects`,
`reviewer?` and `at?`. A review counts while its `version` is the current one.

[Effects](../effects.md) describes what is in the file. Games read it too, so its numbers stay as they are there: whole ones, in millimetres and thousandths. The version is the hash of its bytes. It is
written like this, with a line end after the last `}}`, and every row on a line of its own as compact JSON. Any layout can be read.

```text
{"format":"particle-effects","version":1,
"kinds":{
"spark":{"shape":"streak","colors":["FFFAD0","tint"],"life":[10,20],"radius":[30,4]}},
"effects":{
"burst":{"emit":[{"kind":"spark","count":12}]}}}
```

## Palettes

`id`, `name` (1–100 characters), `colors`, 1–32 with `name` (1–60 characters, unique ignoring case), `color`, `shadow?` and `highlight?`, and `copiedFrom?`.

## Scenes

Scenes and GLBs are right-handed with **Y up**, and the front of a model faces **+Z**. An azimuth is measured around Y: 0 is +Z, 90 is +X. An elevation is measured up from the horizon.

| Field | Type | |
| --- | --- | --- |
| `id`, `name` | | |
| `camera` | [camera](#cameras) | Where the person last looked from |
| `look` | [object](#the-look) | All of its colours and light |
| `terrain?`, `water?` | [objects](#terrain-and-water) | |
| `objects` | list | [Objects](#objects) |
| `groups` | up to 1,000 | `id` and `name` (1–80 characters) |
| `lights` | up to 12 | [Lights](#lights) |
| `particles` | up to 8 | [Emitters](#particles-and-effects) |
| `effects` | list | [Effects](#particles-and-effects) |
| `shots` | list | [Shots](#shots) |

### Cameras

The same in scenes, shots and remarks: `position`, `target`, `projection` (`perspective`, `orthographic`), `fov`, vertical, and `viewHeight?`, the metres that the picture's height covers. An
orthographic camera always has a `viewHeight`, and another one never.

### Objects

| Field | Type | |
| --- | --- | --- |
| `id` | ID | |
| `model` | ID | It shows the model's current version |
| `position` | `[x, y, z]` | Of the model's origin |
| `rotation` | `[x, y, z]` | Degrees: Euler angles in the order X, Y, Z about the object's own axes, so the matrix is `Rx · Ry · Rz` |
| `scale` | number over 0 | The same along each axis |
| `hidden?` | `true` | |
| `part?` | text | Shows only the GLB node of this name and what is under it. Everything that the nodes above it do to it is left out, and so is its own offset: `position` places the node's origin. Its own rotation and scale stay |
| `group?` | ID | A group has no place of its own |
| `colors?` | up to 64 | This copy's colours: `color`, `shadow?` and `highlight?`, by the slot's name of 1–100 characters. A slot is a material's name, or a colour's name in a palette texture |
| `pose?` | object | Holds the object in one moment of a clip: `clip`, the name of an animation in the GLB, and `seconds` from its start. Missing, it stands in its rest pose |
| `attached?` | object | `to`, another object; `spot`, a node of that object's model; `with?`, a node of its own model that meets the spot, or its origin. Both nodes have names that start with `socket_`, in either case |

#### Attached pieces

`position`, `rotation` and `scale` are always the object's own place in the scene, attached or not. The link only says what to do later: move, turn or scale an object, and everything attached to it, directly or
not, moves, turns and scales about it by the same change. Move, turn or scale an attached object alone, and its `attached` goes.

Attaching a piece gives it its place, and the piece keeps its own `scale`:

- Without `with`, its origin is at the spot, and its axes are the spot's.
- With `with`, that node is at the spot and faces it: their Y axes are the same, and X and Z point the opposite ways. The piece's rotation is `spot · half a turn about Y · inverse of the with node`.

The spot's rotation includes its object's. The scales of nodes count for where a spot is, never for its rotation.

A pose is the clip's own: every node, bone and morph target that the clip moves is where the animation has it at that time, by glTF's rules, and the rest is at rest. After the clip's last key it is the last key. A
spot is where the pose has it, so whoever changes the pose of an object also moves what is attached to it. The clip that a film gives an object replaces its pose while the film lasts.

### The look

A scene has all of its colours and light, so nothing depends on defaults. Presets are only a short way for people and agents to fill them in.

| Field | Fields and ranges | |
| --- | --- | --- |
| `background` | colour | Behind everything, where neither a gradient nor a sky is |
| `gradient?` | `top`, `horizon`, `clouds` 0–1, `cloudSeed` whole 0–9999, `stars` 0–1 | A painted sky in place of the background |
| `sky?` | `id`, one of `skies`; `rotation` −180–180; `intensity` 0–4; `visible`; `blur` 0–1; `lightsModels` | An environment map that lights the scene. It turns the way a larger `azimuth` turns the sun. `visible`: it is seen, not only its light, and covers a gradient. `lightsModels`: it also lights the view of a single model |
| `floor` | `show`: `plain`, `grid`, `none`; `color` | The ground around the scene, 0.02 m under it or under its terrain |
| `fog` | `color`, `density` 0–0.12 | |
| `sun` | `azimuth` −180–180, `elevation` 5–90, `color`, `intensity` 0–8, `softness` 0–4 | `softness` is that of its shadows |
| `ambient` | `sky`, `ground`, `intensity` 0–4 | Light from above and from below |
| `exposure` | 0.25–3 | |
| `post?` | [object](#postprocessing) | Missing means none |

[The skill for scenes](../../guide/skills/scenes/SKILL.md) says how to use them.

#### Postprocessing

All of its fields are there: `enabled`, which turns all of it on; `bloomStrength` 0–2, `bloomThreshold` 0–3, `bloomRadius` 0–1; `ambientOcclusion` 0–2, `aoRadius` 0.01–2 metres; `vignette` 0–1; `saturation` 0–2; `contrast` 0.5–1.5;
`depthOfField`, on or off, `focusDistance` 0.1–200 metres, `aperture` 0–1, and `maxBlur`, 0–40 pixels in a picture 1,080 high.

### Terrain and water

| Field | Range | |
| --- | --- | --- |
| `shape` | `rectangle`, `disc` | |
| `width`, `depth` | 0.25–50 | Along X and Z |
| `center` | `[x, z]`, each −100–100 | |
| terrain `thickness` | 0.05–5 | Down from Y 0 |
| terrain `topColor`, `sideColor` | colour | |
| terrain `hills?` | `height` 0–3, `scale` 0.5–20, `seed` whole 0–9999 | Flat when missing |
| water `level` | −2–3 | Y |
| water `color`, `opacity` | colour, 0.2–1 | |

### Lights

`id`, `name` (1–80 characters), `type` (`point`, `spot`), `enabled`, `position` (each −100–100), `color`, `intensity` (0–500 candela), `distance`, how far it reaches (0.25–100), `decay` (1–2; 2 is the inverse square) and `castShadow`. A spot light
also has, always, `target`, the point it aims at, `angle` (2.8–90), half its cone, and `penumbra` (0–1). A point light has none of the three.

### Particles and effects

An emitter of `particles` has `id`, `name` (1–80 characters), `preset` (`fireflies`, `dust`, `embers`, `snow`), `center` (each −100–100), `bounds` (the size of its box, each 0.1–50), `count` (1–1,000), `color`, `size` (0.01–0.5), `speed` (0–3 metres a
second) and `seed` (whole, 0–2,147,483,647).

One of `effects` plays an effect of one of the pack's sets:

| Field | Range | |
| --- | --- | --- |
| `id` | ID | |
| `set`, `effect` | | A set of `effectSets`, and one of its `effects` |
| `position` or `attached` | | Exactly one. `attached` has `to`, an object, and `spot`, a node of its model whose name starts with `socket_` |
| `size` | 0–100 | Times the size it is written at |
| `amount` | 0–1 | |
| `seed` | whole, 0–65,535 | |
| `tint` | colour | |
| `wind` | `[x, y, z]` | Metres a second |

A player of effects counts in thousandths and millimetres, and gets `size`, `amount` and `wind` times 1,000, rounded.

### Shots

A shot is a saved view: `id`, `name`, `width` and `height` in pixels, and `camera`. Names are looked up ignoring case, so keep them unique in a scene. Its `film?` says what moves.

| Field | Type | |
| --- | --- | --- |
| `seconds` | over 0, up to 30 | |
| `fps` | 10, 20, 30 or 60 | |
| `loop?` | `true` | It plays over and over |
| `orbit?` | −3,600–3,600 | Turns the camera around the target |
| `cameraKeys?` | 2–100 | `at` in seconds, `position`, `target`, `fov?` |
| `objects?` | up to 200 | What moves: `object`, or `model` for every copy of it, with `clip?`, the name of an animation in the GLB, `path?`, or both. A `path` has 2–200 positions and needs `object`. `closed?` joins its ends, and `turn?` makes the object face along it. Both are `true` or missing |

## Releases

One entry for every release that was built. Releases themselves are files outside the library.

| Field | Type | |
| --- | --- | --- |
| `version` | text | 1–4 numbers of 1–4 digits with dots between them, such as `1.10`. After `1.9` comes `1.10`: the last number goes up by one |
| `createdAt` | time | |
| `fileName` | text | The zip's |
| `path?` | text | Where it was saved, an absolute path. Missing after a restore |
| `bytes`, `sha256` | | The zip's |
| `models` | list | What it held: `id`, `name`, `version`, `number`, the version's from 1, `note`, the version's, `collision?` in words, and `sha256` of the GLB as released, which isn't the version's own file |

## States

A state is the pack as it was at some moment, under a name. `states/<id>.json` names the files of that time, and they stay in the pack, so a state has none of its own. [`state.schema.json`](state.schema.json) is its JSON Schema.

| Field | Type | |
| --- | --- | --- |
| `id` | ID | |
| `name` | text, 1–120 | Each once in a pack, ignoring case |
| `note?` | text, 1–1,200 | |
| `at` | time | |
| `by?` | text | The agent that kept it. Missing when the person or a release did |
| `release?` | text | The `version` of the release that it was kept for |
| `pack` | object | `pack.json` of that time, [valid](#a-valid-pack), without what a state doesn't bring back: `example`, `favorite`, `project`, `olderOf`, `cover` and `checkpoint` aren't there, and `captures`, `films` and `releases` are empty |

It is written once and never changes. Every file that its `pack` names must be there, as for the pack itself, but for the pictures of reviews. So a file goes only when neither `pack.json`, a removal nor a state names it.

[Returning to a state](../contract-2/operations.md#kept-states) writes a new `pack.json`: all fields that the state has from there, those it lacks from the pack as it is, and in each model the versions of both. With `updatedAt` as now.

- The versions that the pack has keep their places, and so their numbers. Those that only the state has follow, in its order.
- A model without versions in the state has none again, and no `current`. Its versions stay in the state that was kept just before, and returning to that one brings them back.

What the pack has and the state doesn't goes into a removal first. A `reviews` of a model is the state's; `ready` of a version is there if either has it.

## Removals

What anybody removes from `pack.json` can come back, whoever removed it. `removed/<id>.json` holds what was lost, and the files stay where they were. [`removal.schema.json`](removal.schema.json) is its JSON Schema.

| Field | Type | |
| --- | --- | --- |
| `id`, `at` | ID, time | |
| `items` | list, at least 1 | Each has `list`, the name of the list it was in, `index`, its place there before the removal, and `item`, as it was. `objects`, `groups`, `effects` and `shots` also have `scene`, the ID of the scene they were in |
| `links` | list | Objects that stayed and were attached to a removed one: `scene`, and `object` as it was |
| `cover?`, `leadReference?`, `world?`, `releaseScene?` | | If they went along |
| `leadModels?` | list | For each removed model that was in it: `index`, its place there before the removal, and `model`, its ID |

What went along is in it too: a model's references, and its objects in every scene that stayed, with their groups and effects. A scene that is removed is one item, with all that it had. The items of one list are in the order of their `index`. An edit of a scene in the app that takes out an object is undone by its history, and leaves no record.

To put a removal back, go through `items` in order. Skip one whose ID, or name for modules and effect sets, is there again, and one whose `scene` is gone. Insert the others at `index`, or at the end if the list is shorter now. Then

- give an object of `links` its `attached` again, if it has none now and its position, rotation and scale are as they were;
- leave out what would not be [valid](#a-valid-pack): objects of models that are gone, links to objects that are gone, a `group`, an effect or a `look.sky` that the pack no longer has;
- set `cover`, `leadReference`, `world` and `release.scene` only if the pack has none now;
- insert the models of `leadModels` in their order at `index`, or at the end if the list is shorter now. Leave out one that is in it already, that didn't come back, or that would be the ninth.

Save `pack.json`, then delete the record. The latest `at` is undone first.
