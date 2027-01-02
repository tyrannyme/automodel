# The operations

Every operation: its command, its input and its answer. [What callers can rely on](README.md) has the rules for all of them.

**Reading the shapes.** `name?` can be left out. `a|b` is one of these texts. `text`, `int`, `number`, `bool`, `[item]` a list, `[x, y, z]` a position or angles. `= 3` is what counts when it is left out. `null` in an input takes a setting away.
The words of a command fill the fields marked with `¹`, `²` in that order. **Items** names the list whose fields [work as flags](README.md#one-or-many), and a mark inside its braces is on a field of the item.
Every position, size and measurement has the axes of a script: Y up, the front at +Z. An input takes a colour's hex digits in either case.
[operations.json](operations.json) says the same for programs, with ranges, limits and every description, and a test holds the two together.

Every operation takes `pack`, but for those that say *no pack*. Renders, builds and releases are [jobs](engine.md#jobs) and also take `waitSeconds?`. Those that run scripts take `timeoutSeconds?`. Both stand beside the other fields and have nothing to do with each other: the first is how long this call waits before it answers with where the job stands, at most 45, and the second is how long a script may run, 180 unless given and 600 at most. A job that a call stopped waiting for goes on. *Listed* ones are in an MCP client's list, the others are found with `find_tools`.
An operation that writes a file outside the library takes `overwrite?: bool`, and its `to` is [a file or a folder](README.md#files-it-writes).

Shapes used below:

```text
Named      { id, name }
Version    { id, number }
Checks     { status: pass|fail|unavailable, errors: [text], notes?: [text], reason?: text, next?: text }
Budget     { triangles: int, source: model|pack|default }
Camera     { position, target, projection: perspective|orthographic, fov, viewHeight? }
Bounds     { min: [x, y, z], max: [x, y, z] }
Provenance { author?, license?, sourceUrl? }
Acceptance as in the format. In an input, a `pivot` can leave out x, y and z: center, min and center then
Film       as `film` in the format, with models and objects by name or ID
Page<X>    { total: int, items: [X], next?: text }
```

## Packs

```text
pack list ¹query? project?|null older?: bool from?                                       listed, no pack, read
  → Page<{ id, name, models: int, ready: int, planned: int, sceneSupport?: int, favorite?, release?: text, project?: text, older?: int, olderOf?: Named, updatedAt }>
    and { library: file, damaged?: [{ id, problem, next? }], projects?: [{ id, name, packs: int }], unsorted?: int, coming?: { left: int, failed: int, waits?: text, shares?: true } }
  `coming` is there while packs of an older library are [still coming](../format-2/conversion.md#pack-by-pack). They are listed like the others, and any operation on one brings it first. `shares` is there when the copies share their contents with the old files and take almost no room. `waits` says why it can't go on; if that is the old folder, those left aren't listed.
  Counts of models here and in `pack status` and `pack check` leave out those that are only for scenes; `sceneSupport` counts them. `model list` has both, with their `role`.

pack sort ¹packs project?|null newProject?: bool olderOf?|null front?: true      no pack, write, all or nothing
  → { changed: int, project?: { id, name }, front?: Named, sort?: ID, next? }     `sort` and `next`, the call that takes it back, are missing when nothing changed.
pack unsort ¹sort? again?: bool                                 no pack, write → { changed: int, kept?: int }     The last sort, if none is named.

project list ¹query? from?                                      no pack, read → Page<Project>
project set ¹name folder?: file|null                            no pack, write → Project     Without `folder`, the one the caller works in.
project rename ¹project ¹name                                   no pack, write → Project
project remove ¹project                                         no pack, write
  → { project: { id, name }, packs: int, notes: [text], next }     `next` is the call that puts it back.
project put-back ¹project?                                      no pack, write → Project     The last one removed, if none is named.
  Project is { id, name, folders?: [file], packs: int }
pack show ¹pack query? fullStyle?                                        listed, read
  → { id, name, project?: { id, name }, older?: int, olderOf?: Named, style, leadReference?: Named, leadModels?: [Named], triangleBudget: Budget, noTextures?,
      palettes: [{ id, name, colors: [{ name, color, shadow?, highlight? }] }], colourStarts?, notes: [{ id, title }],
      references: Page<{ id, name, note, model?: Named }>, documents: Page<{ id, name, note, type, pages? }>, packRemarks?: Page<{ id, text }>,
      checkpoint?, states?: int, world?: { scene: Named, shot: Named, at }, models: Page<{ id, name, status, folder?, role?, brief? }>,
      modules: [{ name, summary, importers: int, outdated?: int }], effectSets: [{ name, effects: int }], skies: [Named],
      scenes: Page<{ id, name, objects: int }>, captures: Page<{ id, name? }>, profile?,
      release: { license?, notes?, keepPartNames?, fbx?, scene?: Named, next? }, more?: { palettes?, modules?, effectSets?, skies?: int }, next? }
  The fields come in this order: first what says how the pack looks, as on its page in the window, then what it holds, and the release last. The texts of `notes` are in `pack notes`.
  `packRemarks` are the person's remarks about the pack as a whole, those without a `view`, that are `waiting`. Each `text` is cut at 500 characters.
  `license` and `notes` of `release` are cut at 240 characters, here and in `pack edit`. Then its `next` is `pack check`, which has them whole.
  Each page has what fits: at most 40 of a kind, and the whole answer is at most 60,000 characters. A page's `next` is the `list` of its kind, which goes on
  where the page ended; documents are in `reference list`. For models, unfinished ones and the last changed come first here, and `next` is `model list` from its start.
  If it would still be longer with every page empty, the ends of `skies`, `effectSets`, `modules` and `palettes` are left out, in this order and no more than it takes. `more` says how many of each are missing. Nothing else is cut for it.
  `palette list` and `sky list` have them all, and `query` finds a module or an effect set by its name.
  `query` keeps what has that text in its name, tags or folder, and shows a model's brief and a reference's note.
  `style` is cut at 4,000 characters, unless `fullStyle` is given. Then the answer's own `next` is the call for all of it.

pack create ¹name style? triangleBudget? noTextures? license? project?|null newProject?: bool       listed, no pack, write
  → as pack show. A new pack has no scene.

pack edit ¹pack name? style? leadReference?|null leadModels?|null triangleBudget?|null noTextures? favorite? license?|null releaseNotes?|null keepPartNames? releaseFbx? releaseScene?|null
          world?: { scene, shot, at? }|null                    listed, write
  → { id, name, style, leadReference?: Named, leadModels?: [Named], triangleBudget, noTextures?, favorite?, release, world? }
  `leadReference` and up to 8 `leadModels`, in their order, show best how the pack should look. The window shows them large on the page of the pack, and picks some itself when they are missing or taken away with `null`.

pack copy ¹from models? palettes? modules? effectSets?          write
  → { from: Named, items: [{ kind: model|palette|module|effectSet, id?, name, version?, already?: true }], next? }
  Items that a model needs come with it. `already`: the pack had it.

pack remove models? scenes? palettes? references? documents? skies? captures? films? notes? modules? effectSets? shots?: [{ scene, shot }]       write, all or nothing
  → { id: the removal's, items: [{ kind, id?, name }], objects?: int, next }
  `objects` counts the copies that went out of scenes. `next` is the call that puts them back.

pack put-back ¹removal?                                        write
  → { items: [{ kind, id?, name }], objects?: int, left: int }    The last removal, if none is named.

pack keep ¹name note?                                          write     → State
pack states ¹pack from?                                       read      → Page<State>     The latest first.
pack compare ¹state from?                                     read
  → { state: State, changes: Page<{ in, id?, name?, how: new|gone|changed, then?: Version, now?: Version, keys?: [text] }> }
pack return ¹state                                            write, all or nothing
  → { state: Named, changed: int, kept?: Named, next? }     `kept` is the state just before, and `next` the call that brings it back.
    State { id, name, note?, at, by?, release?, models: int }

pack notes ¹pack                                              read      → { total, items: [{ id, title, text, updatedAt }] }
pack note ¹title ²text note?                                  write     → { id, title, text, updatedAt }     `note` changes that one.
pack checkpoint objective completed next issues                write     → { objective, completed, next, issues, updatedAt }

pack status ¹pack                                             read
  → { id, name, models: { total, planned, inProgress, ready }, jobs: [Job], claims: [Claim], outdated: [{ module, models: int, names: [text] }], outdatedNext?,
      reviews: [{ id, by, models: int, createdAt }], release: { version, blockers: [{ problem, models?: int }], next? } }

pack backup ¹to                                               job       → { file, bytes, leftOut?: [text] }
pack restore ¹file                                            job, no pack → { id, name, olderOf?: Named, leftOut?: [text] }     Also a backup of format 1. `name` has a number, `Market (2)`, if there is a `Market`.
pack delete ¹pack confirm                                      job, a person's → { id, name, file: the backup, front?: Named }     `confirm` is the pack's exact name.

pack check ¹pack godot?: bool state?                                  listed, job
  → { ready: bool, version, last?: { version, createdAt }, models: int, readyModels: int, blockers: [Problem], warnings: [Problem], license?, releaseNotes?, scene?: Named,
      collision: { changes?: [{ id, name, before, after }], shapes: [{ shape, models: int, names: [text] }], report?: file },
      godot?: { checkedAt, checked: int, failed: int, failing: [{ id, name, why: [text] }], report: file, changedSince: int }, next }
    Problem { problem, models?: int, names?: [text], fix? }     `names` has the first 12.

pack release ¹pack to? = "." version? wip? fbx? models? folder? state?      listed, job
  → { file, version, wip: bool, models: int, leftOut?: int, files: int, bytes: int, fbx: { made: int, reused: int, omitted?: int }, notes?: [text] }
  `models` and `folder` are for a draft (`wip`). `version` is without `-wip`. [What the ZIP holds](releases.md).

pack pictures ¹pack to? = "." overwrite?      job
  → { folder, cover: file, grid: file, spin: file, models: int, bytes: int, notes?: [text] }     With the cover and the grid. [What is in the folder](releases.md#store-pictures).
```

### Projects and older copies

A pack can be in one project, and the projects are the person's own list, the same in every Auto tool. A pack keeps only [the project's ID](../format-2/pack.md#projects-and-older-copies).

- **`project`** is a name in any case, or an ID, and `null` is No project. One that isn't in the list is `not_found`. The message has the nearest names, and `next` is the same call with `--new-project`, which makes it. So a typing mistake makes no second project. With a project of that name, `newProject` changes nothing.
- **A new pack** without `project` goes into the project of the folder that the caller works in, by the same list. A folder without one leaves the pack unsorted. `pack edit` has no `project`: `pack sort` takes one pack too.
- **`project set`** gives the project a folder, for every Auto tool, and makes the project if there is none of that name. With `null` it only does the latter. Packs made there before stay where they are. A folder that isn't there is `not_found`.
  - The closest folder counts, so a project can lie in the folder of another. Links are followed first, on both sides.
  - The home folder, and one above it, would take in everything else, and is `bad_input`. A folder that another project has moves to this one if an agent gave it to that. One that the person chose is `conflict`, and the message names its project: only they move it, in the window. What comes through the command or MCP counts as an agent's.
- **`project list`** has every project of the shared list, also those that only other tools use: first the ones with packs in this library, then the rest, both in the list's order. `projects` in `pack list` are only the first kind.
- **Taking a project apart** is for this library alone: `pack sort` with its packs and `null`. No other tool's things move, the shared list keeps the name and its folders, and `pack unsort` puts the packs back.
- **`project rename`** goes for every Auto tool too. The ID stays, so nothing has to be sorted again. A name that another project has, ignoring case, is `conflict`.
- **`project remove`** is for a person who wants the shared name itself gone, in every Auto tool. It goes with its folders, and `notes` says that other tools may use it: the list doesn't know which. `packs` are those of this library that have no project now. They keep its ID, so nothing in a pack changes, and count as `unsorted`.
- **`project put-back`** brings a removed one back with its ID and folders, and so the packs of every tool. Other changes of the list since stay. If its name or a folder of it is another project's by now, it is `conflict`. The library keeps the last 50 that were removed through it; for one that is gone, the answer is `not_found`.
- **An older copy** stands behind the living pack. `pack list` counts the copies in `older` of the pack in front and lists them only with `older`, or when `query` fits the copy and not the one in front; they have `olderOf` then. In every other way they are packs like others, and a name that two packs of one family have means the one in front.
- **`pack sort`** does one of three things. An older copy in `packs` stands for the pack in front, so the whole family goes along with `project`. `olderOf` puts packs behind that one, together with their own older copies, and `null` lets each stand by itself, in the project that its front one has. With `front`, the one pack takes the front place and the project, and all others of its family stand behind it.
- **When the pack in front is deleted**, the next of its family takes its place and its project, and `front` in the answer names it. The others stand behind that one.
- `changed` counts the packs whose place is another than before. `projects` in `pack list` counts packs in front, and `unsorted` those that nobody has put in a project or in none.
- **`pack unsort`** takes back a sort whole. A pack that was sorted otherwise since stays, and `kept` counts those. A project that the sort made stays in the list. The library keeps its last 50 sorts; for one that is gone, the answer is `not_found`.
- [A conversion](../format-2/conversion.md#sorting) sorts the packs it brings, and answers with its `sort`, the `projects` they went to, and `older`, how many stand behind another now.
- None of this changes a pack's `updatedAt`, or renames, moves or deletes anything.

**`fix`** is a command that can be run as it is. Where it takes models, it has those in `names`, such as `automodel review start Crate "Market stall" --pack Market`. It is one command. Only what the agent has to find or ask for is a word in capitals: `automodel model build Lid --code @FILE --pack Market`.

**`godot` of `pack check`** is there with `godot: true`, and after that in every check of the pack: always the last one, with the time it was made in `checkedAt`. So nothing has to be measured again to look at it. [What is measured, and the report](releases.md#checked-in-godot).

### Kept states

A pack can keep [the state it is in](../format-2/pack.md#states) under a name. That takes the place of a second pack with the name "archive" or "v1.0": it costs a small file, since no version is stored twice, and nothing new stands among the packs.

- **`pack release` keeps a state by itself**, unless it is a draft or was made from a state. It has the release's version for its `name` and `release`; if the name is taken, it is `1.2 (2)`. Releases from before have none.
- **`pack keep`** is for the moment before a big change or a trial. A name that a state of the pack has, ignoring case, is `conflict`. A state never changes, and is named by its name, or by the version of its release.
- **`pack compare`** says what is other now. `in` and `keys` are as in [what agents did](window.md#what-agents-did), and `new` is what came since. A model whose current version is another has both, `then` and `now`, and one that was only planned has just `now`.
- **`pack return`** brings back all that a state holds. The pack's name, its place among the packs, `favorite`, `cover`, `checkpoint`, captures, films, releases and remarks stay as they are.
  - A model's older version becomes the current one again, and the newer ones stay in its list with their numbers. An approval stays with its version.
  - A model that was only planned is planned again, without versions, and a new build of it has the number 1. Returning to the state in `kept` brings its versions back, after those it has got since.
  - What is new since goes out, as with `pack remove`, and `pack put-back` can bring it back alone. What was removed since comes back.
  - The state just before is kept first, as `Before returning to 1.2`, if no kept one is the same. One that lacks a version of a model that is planned again isn't the same, whatever the current version is. When the pack is in that state already, `changed` is 0 and nothing is kept.
  - It is one step of the agent's, which the person can take back in the window. Another's claim on anything it would change is `claimed`, and a job that builds on what it changes ends with `conflict`.
- **`pack check` and `pack release` with `state`** look at that state, its licence and scene too, and leave the pack as it is. The release gets a version of its own, since each is used once, and stands in the pack's `releases` like any other.
- **`model inspect --version`** draws an older version, with its own checks. So nobody has to return to a state to see it.

## Models

```text
model list query? folder? status?: planned|in-progress|ready from?                listed, read
  → Page<{ id, name, status, folder?, role? }>

model show ¹models history?: bool from?                                         listed, read. At most 20
  → { items: [{ id, name, brief, tags, status, folder?, role?, collision?, provenance?, triangleBudget: Budget, acceptance?, references: [Named], current?: Version,
      versions: int, geometry?, reviews: [{ mode, version: Version, verdict, defects, reviewer, at }],
      script?: { version: Version, base: empty|parent, type, code, over?: [{ version: Version, code }] }, history?: Page<{ id, number, note, source, createdAt, ready?, parent?: int }> }] }
  `from` goes with `history`, which is for one model and has the newest version first. `script` is there for one model: the script of the current version, and in `over`, oldest first, those that it builds on.

model plan models: [{ ¹name, brief?, folder?, tags?, role?, triangleBudget?, acceptance? }]          listed, write, all or nothing. Items: models
  → { items: [{ id, name, folder?, exportsAs? }] }     `exportsAs` when the name in a release will be another.

model build models: [{ ¹model, code, note?, palette?, references? }] preview? = true world? save? = true          listed, job. Items: models
  → { built: int, failed: int, checksFailed: int, items: [Built], sheets?: [text], next? }
  A model's whole new script, for one that is planned or has versions. [What the checks look for](checks.md).
  Without `palette`, here and in `model refine`, a script has the one that the model was built with, else the pack's only one. With several to choose from it has none.

model refine models?: [{ ¹model, edits?: [{ old, new }], code?, note?, expected?: a version's id or number, palette?, references? }]       listed, job. Items: models
             module? only?: [model] preview? = true world? save? = true
  → as model build
  `edits` are exact replacements in the current version's script, and `[]` or neither runs it again, on the modules as they are now. `code` is a script that starts from the current version's model.
  Instead of `models`, `module` runs every model again that was made with an older version of it, or those in `only`. `conflict` if `expected` isn't the current version any more.

    Built { id, name, version?: Version, status?, triangles?, size?: [x, y, z], materials?: int, checks?: Checks, clips?: [{ name, seconds, loop }], printed?, world?: { onScreen?: [w, h], copies: int, notes?: [text] },
            geometry?, validation?, warnings?: [text], error? }
    One that failed has only `id`, `name` and `error`. `geometry` and `validation` are whole when it is the only one. `size` is there when it isn't, as `geometry` has it.

model edit edits: [{ ¹models, name?, brief?, folder?|null, tags?, addTags?, removeTags?, role?: deliverable|scene-support, collision?: auto|box|convex|trimesh|none, provenance?|null,
           triangleBudget?|null, acceptance?|null, current?: a version's id or number, ready?: false }]        write, all or nothing. Items: edits
  → { total: int, items: [as model list, with what was changed] }     At most 50 items are shown.
  `name`, `brief`, `acceptance` and `current` are for a single model. `ready` can only be taken away here (`--no-ready`): a review gives it. An item is `{ models, … }`, so in a shell `--models`, or words, start the one item, and none of them go with `--edits`.

model inspect ¹model view? version? node? clip? seconds? to?                              listed, job
  → { id, name, version: Version, view, node?, clip?, seconds?, checks: Checks, geometry, layout?, world?, file? }
  `view` is perspective, front, side, back, left, top, bottom, low, review, contacts, expressions, portrait, wireframe or world. These are sheets, and `layout.panels` says what is where in them:
  - review: perspective, front, side, back and low, and the first of them once more at the size of a thumbnail. A panel has its `view`.
  - contacts: close-ups of the places that the checks name and those where parts cross or leave a slit, at most 9. A panel has its `kind` and `parts`, and the `finding` if a check names it.
  - expressions: the face at rest and with each of up to 8 expressions, framed on what moves. The expression's name is in `parts`, or `rest`.
  - portrait: a character's head from three sides, and the texture of its face if it has one.
  With nothing to show, contacts and expressions are the perspective view, and `panels` is empty. world without one in the pack is `bad_input`.

model query ¹model code                                                       job  → { id, name, version: Version, printed, geometry }
model complexity ¹model version? compareTo? parts? = 12                         read
  → { id, name, version: Version, triangles, vertices, draws, materials, textures, imageBytes, fileBytes, size, budget: { triangles, source, over: bool }, heaviest: [{ name, triangles, vertices }], parts: int, comparison?: { version: Version, triangles, vertices, draws, materials, textures, imageBytes, fileBytes, change: { triangles, vertices, draws, materials, textures, imageBytes, fileBytes } }, warnings: [text] }
  `change` is this version's numbers less the other's.
model textures ¹model texture? to?                                             read → { items: [{ name, uses: [text], width?, height?, bytes, file? }] }
model play ¹model to?                                                         job  → { id, name, version: Version, clips: [{ name, seconds, loop, tracks, unboundTracks, move, turn, lowest, expression?, loopGap?, rootTravel?, defects }], frames: int, views: [text], file? }
model game-camera ¹models fov distances width? height? to?                      job  → { width, height, fov, distances, items: [{ id, name, version: Version }], file? }

model import ¹files? samples?: [tree|cart|lantern|rock-large] model? name? folder? note? code?     listed, job
  → { items: [{ file?, sample?, id?, name?, version?: Version, triangles?, materials?, size?, checks?, error? }] }     `model`, `name` and `note` are for a single file, and `code` for one with `model`.
model export ¹models to format?: glb|fbx|vox = glb for?: unreal                 listed, job
  → { items: [{ id, name, file?, clip?, releaseBytes?, leftOut?: [text], error? }] }
```

**`--no-save` tries a build.** `model build` and `model refine` then run the script, check the model and draw it as always, and leave the pack as it was. Its item has no `version` and no `status`, but `printed` as ever, so a script can also measure what it made. A planned model stays planned.
A script with an `export default` in `model query` is `bad_input`, as nothing would come of what it exports. `next` is the `model refine` with `--no-save`.

**The script of an imported version.** Whoever changed a model outside of Automodel gives the script along: `automodel model import crate.glb --model Crate --note "Rounder lid" --code @fix.ts`. It is kept as the version's script, one that started from the version before, and `model show` has it.
It is neither run nor checked, since it may need more than a script has here. `model refine` with `edits` runs it like any other, and fails like any other. Without `note`, the version's note is `Imported` with the `name`, or else with the file's name, its first letter a capital: `Imported New` for `new.glb`.

**Samples** are four models of Kenney's Fantasy Town Kit, free under CC0, that come with Automodel, to try a scene or a release with before there are models of your own. `--sample` can be given up to four times. Each makes a new model:

| Sample | `name` | `tags` |
| --- | --- | --- |
| `tree` | Round tree | `foliage` |
| `cart` | Market cart | `prop` |
| `lantern` | Street lantern | `prop` |
| `rock-large` | Large rock | `terrain` |

Its version has the `source` `sample` and is ready without a review. The model's `provenance` is `{"author":"Kenney","license":"CC0-1.0","sourceUrl":"https://kenney.nl/assets/fantasy-town-kit"}`. `folder` goes with samples, `files`, `model` and `name` don't. Its item in the answer has `sample` for `file`.

## Modules, palettes, effects and skies

```text
module save ¹name code? edits?: [{ old, new }] expected?: version                listed, write
  → { name, version, created?: true, summary, lines: int, importers: { total, outdated, names: [text] }, next? }
module show ¹name version?                                                     read → { name, version, type, summary, code, importers: [{ id, name, outdated?: true }] }

palette save ¹name colors: [{ name, color, shadow?, highlight? }] palette?       write → { id, name, colors }     `palette` changes that one.
palette list                                                                  read  → { total, items: [{ id, name, colors, copiedFrom? }] }

effects save ¹set kinds? effects? remove?: { kinds?, effects? } restore?: version starter?: bool        write → { name, version, previous?, effects: [text], kinds: [text] }
effects show ¹set effect? version? from?                                        read  → Page<a row of the file> and { name, version, review? }
  Without `effect` the rows are the set's effects, then its kinds. With it they are its emitters, and `review` is the last verdict on it, if one was given on this version of the set.
effects preview ¹set effects mount?: still|moving speed? wind? seed? amount? = 1 size? = 1 tint? distance? skyFade? plain?      job
  → { name, version, items: [{ effect, light: bool, bytes, peak, coverage, warnings, ticks, distance, clip: file }] }
  What a set's file holds has the file's own numbers. How an effect is played has metres, factors and `#`.

sky add ¹file name? provenance?                                                write → { id, name, type, width, height, bytes, sun? }
sky list                                                                      read  → { total, items: [the same] }
```

## Scenes

```text
scene create ¹name from?: scene                                                write → { id, name, objects: int }     `from` copies that one.
scene edit ¹scene name                                                         write → { id, name, objects: int }

scene list ¹query? from?                                                       read  → Page<{ id, name, objects: int }>
scene show ¹scene? query? objects? include?: [look, colors] picture?: bool       listed, read, or a job with `picture`
  → { id, name, camera: Camera, bounds?: Bounds, fit: Fit, objects: Page<Object>, byModel?: Page<{ id, name, count, bounds? }>, groups: [{ id, name, objects: int }], shots: [{ id, name, width, height, film?: seconds }],
      look?, terrain?, water?, lights?, particles?, effects?, colors?: { MODEL: { SLOT: colour } } }
    Object { id, model: Named, position, rotation, scale, part?, hidden?, group?: Named, colors?, pose?, attached?, bounds?: Bounds, ground?: number }
  Of more than 80 objects, `objects` has only its `total`, with no `items`, and `byModel` counts them. `query` and `objects` then choose some, up to 150. A pack may have no scene. `ground` is the height of what is under it.

scene arrange ¹scene?                                                         listed, write, all or nothing
    clear?: true
    add?: [{ model, position?, rotation?, scale?, part?, hidden?, colors?, pose?, attach?: { to, spot, with? } }]
    change?: [{ object, position?, rotation?, scale?, hidden?, colors?|null, pose?|null, attach?|null }]
    duplicate?: [{ object, position?, rotation?, scale?, hidden?, colors?|null, pose?|null }]
    arrays?: [{ shape: row|grid|circle|chain|spots|map, count?, spacing?: number|[x, z], axis?: x|z, columns?, radius?, facing?: center|outward, part?, legend?: { SYMBOL: model }, rows?: [text],
                run?: [{ model, count }], spot?, with?, onto?: model, model?, objects?, position?, rotation?, scale?, colors?|null, pose?|null,
                jitter?: { position?, rotation?, scale?, seed? }, group?: true|text }]
    align?: [{ objects, axis: x|y|z, to: min|center|max }]
    distribute?: [{ objects, axis, gap? }]
    remove?: [object]
    groups?: [{ group?, name?, objects?, hidden?, move?, rotate?, scale?, ungroup? }]
    reseat?: bool
    look?: Look terrain?|null water?|null lights?: [Light] particles?: [Emitter] effects?: [Effect]
  → { id, name, fit: Fit, objects: int, created: Page<Object without model, bounds and ground>, groups?: [{ id, name, objects: int }], look?, notes?: [text] }
    Fit { problems: int, items: [text] }
  In the order above. `lights`, `particles` and `effects` replace the whole list; an item without `id` is new, and a light has a `decay` of 2 and no shadow unless it says so. `effects` need only `set`, `effect` and `position` or `attached`.
  Rotations are degrees. The pack's first scene counts if none is named, and is made, as `Scene`, if the pack has none.

    Look { preset?: studio|morning|golden|sunset|mist|moonlight, background?, gradient?|null, sky?|null, floor?, fog?, sun?, ambient?, exposure?, post?|null }
    Each part merges into what the scene has. A preset comes first and sets [its light](#scenes), not a sky, `post` or a floor colour that was chosen. `sky` takes `{ id: name or ID, rotation?, intensity?, visible?, blur?, lightsModels? }`. A new, turned or dimmed sky moves the sun with it
    unless `sun` is in the same call. `post` starts from [these values](../format-2/conversion.md#the-defaults-of-format-1), and a new `gradient` from that of `day`, without clouds or stars.

scene camera ¹scene? position? target? projection? fov? viewHeight? frame?: [object]|all view?: front|back|right|left|top|bottom focus?: object save? = true       listed, job
  → { id, name, camera: Camera, bounds?: Bounds, width, height, objects: { drawn: int, hidden?: int, framed?: int } }     With a quick picture. Without a change, what it sees now.

scene shot ¹name scene? width? = 1280 height? = 720 position? target? projection? fov? viewHeight? frame?: [object]|all view?: front|back|right|left|top|bottom
           film?: Film|null world?: true|[x, y, z]         job
  → { id, name, scene: Named, width, height, camera: Camera, world?: { at }, film?: { seconds, fps, frames, width, height, seam?, notes? } }     With a picture, or eight frames of its film.
  New, or changed: what is left out stays, and a new one starts with the scene's camera. A film has 30 `fps` unless it says so. `world` makes it the pack's world.

scene capture ¹scene? shot? width? height? format?: png|webm|gif = png traced?: bool to?        listed, job
  → { id, name?, type, file, scene: Named, shot?: Named, camera, bounds?, width, height, seconds?, fps?, frames?, seam?, notes?, written?: the file at `to` }
  A PNG has traced light. A film looks as `scene shot` shows it, unless it is `traced`: then every frame is, like a PNG.

scene ground ¹scene? objects?                                                  job  → { id, name, camera, bounds?, width, height, objects: { drawn, framed? } }     With a picture of how they stand.
```

**`notes` of `scene arrange` and `scene capture`** name each light that is on and shut in on all sides by an object, by glass too, such as one inside the closed head of a street lamp: in traced light nothing around it is lit, with `castShadow` or without. A note says which light it is, which object and which of its parts shut it in, and to move the light outside. It is no error, and the scene is saved and drawn as asked.

**Looking changes nothing.** `scene show --picture`, `remark view`, `scene camera` without a camera or with `--no-save`, `scene ground`, `model inspect`, `model query`, and `model build` and `model refine` with `--no-save` draw or measure, and leave the pack as it was, `updatedAt` too. `scene capture` only adds its picture. `scene shot` saves its shot, so it is a change even when
it was only meant to look.

The presets are the moods that the person picks in the window, by the same names. Capitals don't matter: `Golden` is `golden`. These words count too: `day` is `morning`, `warm` is `golden`, `dusk` is `sunset`, `night` is `moonlight`. A preset sets what is in this table, and nothing else:

| | `studio` | `morning` | `golden` | `sunset` | `mist` | `moonlight` |
| --- | --- | --- | --- | --- | --- | --- |
| `sun` azimuth, elevation | −34, 51 | −45, 26 | −55, 24 | −60, 7 | 35, 38 | 120, 38 |
| color, intensity, softness | `#ffffff`, 2, 1 | `#edf5ff`, 2, 1.5 | `#ffd5a0`, 2.4, 3 | `#ffb07a`, 2.2, 2.5 | `#f0efda`, 1.2, 4 | `#b9d4ff`, 1.4, 3 |
| `ambient` sky, ground, intensity | `#ffffff`, `#c3c4c7`, 1.3 | `#c0daf1`, `#849f94`, 1.2 | `#b8cde7`, `#b19b78`, 1.1 | `#a9b4d6`, `#8f716a`, 1 | `#d4e8e6`, `#8aa494`, 1.5 | `#849cc6`, `#45506b`, 0.55 |
| `exposure` | 1 | 1 | 1.1 | 1.05 | 1 | 0.9 |
| `gradient` top, horizon | none | `#82b9dd`, `#d7e8ee` | `#91bbd1`, `#f5dab2` | `#2e4a6b`, `#f2a27c` | `#a6c6cb`, `#e1e7db` | `#172943`, `#647c98` |
| clouds, stars | | 0.4, 0 | 0.45, 0 | 0.6, 0 | 0, 0 | 0.3, 0.8 |
| `fog` color, density | `#3a3a3d`, 0 | `#c7dfe8`, 0.015 | `#eed5b5`, 0.013 | `#e0a487`, 0.01 | `#d4e2d9`, 0.045 | `#526d88`, 0.025 |
| `background` | `#3a3a3d` | as `fog` | as `fog` | as `fog` | as `fog` | as `fog` |
| `floor.color` | `#555557` | `#d9d9dc` | `#d9d9dc` | `#d9d9dc` | `#d9d9dc` | `#d9d9dc` |

What the person or an agent chose besides the light stays: `floor.show`, `post`, the sky and the `cloudSeed` of a gradient that is there. So does the floor's color, but for two cases: `studio` always sets its own, as its floor goes over into the dark behind it, and the others replace that one, `#555557`, with theirs. A field given in the same call goes over the preset, so `look: { preset: "golden", floor: { color: "#d9d9dc" }, post: null }` starts afresh.

Scenes that are there keep their look, whatever preset they began with: a scene has values, not the name of a preset.

A new scene has `studio` with `floor.show: plain` and no `post`, and a perspective camera at `[5.5, 4.5, 7]` that looks at `[0, 0.7, 0]` with 36 degrees.

### Arrays

Each array of `scene arrange` makes objects at places that follow from its `shape`. Metres and degrees, in the scene's axes: X to the right, Y up, Z to the front. A field that the shape has no use for is `bad_input`.

| `shape` | Needs | Its places, in this order |
| --- | --- | --- |
| `row` | `count`, `spacing` as one number | Along `axis`, from its low end, `spacing` between origins, the middle at `position` |
| `grid` | `count`, `spacing` | `columns` along X, by default the root of `count` rounded up, then the next row to the front. The middle of the whole is at `position`; a shorter last row starts at the left like the others |
| `circle` | `count`, `radius` | From the front, +Z, by way of the right, +X, evenly around `position` |
| `chain` | `count`, `run`, `position`, `spot`, `with` | The first object is at `position` with `rotation`. Each next one is attached: its spot `with` to the last one's `spot`. `count` times the whole `run` |
| `spots` | `model`, `onto`, `spot` | On each spot of that name of each object of the model `onto` that nothing is attached to yet, also of objects from an array before it. None free makes none; no spot of that name is `not_found` |
| `map` | `position`, `legend`, `rows` | `position` is the first cell's. Columns go right, rows to the front. A digit after a symbol, 1 to 3, is quarter turns about Y. A cell is as wide as the `x` of its tile's `acceptance.grid`, or else its bounds. Rows of different lengths, tiles of different sizes and a symbol without a tile are `bad_input`, naming the row and column |

**What is repeated** in a `row`, `grid` or `circle`: either `model`, which needs `position`, or `objects`. Both or neither is `bad_input`.

- **`model`** makes `count` new objects, each with `rotation`, `scale`, `colors` and `pose`. `part: "*"` makes one of each part of a kit, without `count`: its `separateParts`, or else every node with a mesh.
- **`objects`** are copied as one set. They stay where they are and are the first of `count`, so `count` is 2 or more and `(count − 1) × objects` are new. The set's place is the middle of the box around its objects' origins. A copy keeps the scale, colours, pose and part of what it copies, so `position`, `rotation`, `scale`, `colors`, `pose` and `part` are `bad_input`. What was attached to an object of the set is attached to its copy; a link to anything else goes.

A row or grid of copies goes on from the set to the right and to the front, as the set has the first place.

**`facing`** goes with `circle`: `center` turns each object's front, +Z, to the middle, and `outward` away from it, as a turn about the scene's Y after its `rotation`. Without it all keep their `rotation`. A copied set never turns, so the ring lies where that is right:

- One object, with `facing`: `radius` in front of it is the middle for `center`, and `radius` behind it for `outward`, by where its own front points. The others follow counterclockwise, seen from above, as in any circle.
- Several objects: the same, as if the set's front were +Z.
- Without `facing` the middle is `radius` behind the set, toward −Z, and no copy turns.

**`jitter`** moves each object off its place by chance. The first object of a copied set stays.

| Field | What it does |
| --- | --- |
| `position` | Up to this many metres either way, along X and along Z by themselves. Never up or down |
| `rotation` | Up to this many degrees either way, about the scene's Y |
| `scale` | Times 1 − this to 1 + this |
| `seed` | A whole number, 1 when missing |

It goes with `row`, `grid` and `circle`. The same call always gives the same places. The numbers are mulberry32's, started with `seed` as 32 bits without a sign, one after the other through the whole array. A number `n` from 0 to 1 becomes `(n × 2 − 1) × amount`. Each object takes one for `rotation`, one for X, one for Z and one for `scale`, in this order; an amount that is missing or 0 takes none, and neither does a first set that stays. A copied set is moved, turned and scaled about its middle as one.

**`group`** puts all new objects of the array in one new group, and for `objects` the first set too, which leaves its old group. A text of up to 80 characters is its name. `true` names it after what it holds: `Barrel row`, `Barrel grid`, `Barrel ring`, for a set of several `Set row`, and for the other shapes `chain`, `spots` or `map`. Another group may have the same name. Without `group`, new objects of a `model` are in none, and copies go by the rule of `duplicate`: copies of a whole group are a new group for each copy, `Stall copy`, and copies of some of its members join it.

`created` in the answer has only what is new, in the order it was made, never the first set. `groups` has the new group, with the number of all its objects. Rotations in answers are from −180 to 180.

## Pictures, documents and studies

```text
capture list ¹query? from?                                                     read  → Page<{ id, name?, type: png|webm|gif, scene?: Named, shot?: Named, seconds? }>     The pictures, then the films, each oldest first.
capture show ¹capture to?                                                      read  → { id, name?, scene?: Named, file }     With the picture. A film has its `file` alone, and is copied as it is by `to`.
capture edit ¹capture name?|null cover?: bool                                  write → { id, name?, cover?: true }
reference add ¹files? captures? model? name? note?                              listed, write → { items: [{ file?, id?, name?, type?, error? }] }     Pictures, Markdown and PDF. `captures` keeps some as references.
reference list ¹query? model? from?                                            read  → Page<{ id, name, note, type: png|jpg|webp|md|pdf, model?: Named, pages?: int }>     The pictures, then the documents, each oldest first.
reference show ¹reference                                                      read  → { id, name, note, model?: Named, file }     With the picture.
reference read ¹document page? query? view?: bool                              read  → { id, name, note, type, pages?: int, file?, items: [{ page, text }], next? }     `view` adds the page's picture.
reference edit ¹reference name? note?                                          write → { id, name, note }     A document too.
study show ¹topic                                                             no pack, read → { topic, text }
study search ¹query? collection? from?                                         no pack, read
  → Page<{ id, name, description, tags?: [text], files?: [file], metadata?, collection?: Named, creator, license, sourceUrl? }>
  The library's collections, or with a `query` or `collection` its models: these have `tags`, `files`, `metadata`, as the library has it, and `collection`. At most 30 at a time.
polyhaven search ¹query? type: textures|hdris|models category? limit? previews?   no pack, read
polyhaven download ¹id type resolution?                                        no pack, write
polyhaven import ¹id model? name? resolution? preview?                          job → Built and { cached: bool, polyhaven: [use] }
```

**PDFs.** `reference add` keeps a PDF [as a file alone](../format-2/pack.md#documents), without reading it. `reference read` then answers with its `file`, no `pages`, and `items` empty; `next` says to open the file. `page`, `query` and `view` are `bad_input` there, with the same `next`. A PDF from an older pack has `pages`, its text and its pictures as before, and its `file` too.

The answers of `polyhaven search` and `polyhaven download` stay as they are, without `null`.

## Remarks

```text
remark list ¹pack? state?: waiting|answered|done|all = waiting from?             listed, pack may be left out, read
  → Page<{ id, pack: Named, state, createdAt, text, about?: Named, marks?: int, picks?: int, answers?: int, takenBy? }>
remark wait ¹pack? waitSeconds? = 45                                          pack may be left out, read → { remark?: Remark }     The oldest free one, taken for the caller. One that the caller holds already isn't free. None, and exit code 7, when time ran out.
remark show ¹remark                                                           no pack, read → { remark: Remark }     Takes it, if it is free.
remark view ¹remark version? close?: bool mark?: int to?                       no pack, job
  → { remark: id, model?: Named, version?: Version, scene?: Named, camera: Camera, pose?: { clip, seconds }, close?: { box: [left, top, right, bottom] }, width, height, notes?: [text], file? }     With the picture.
remark answer ¹remark ²text done?: bool                                        no pack, write → { id, state }
    Remark { id, pack: Named, createdAt, updatedAt, state, text, view?, marks, picks, answers, takenBy?, changed?: [text], next }     With its picture.
```

A mark's `place` and what it `pointsAt` are [as in the file](../format-2/remarks.md#marks), and so is their order. When the first part of the first item has several loose pieces, meshes that share no corner, that item has a `piece` too:
`{ number, of, size, center }`, the piece at `place`, `of` how many there are, and its size and middle in the model's own metres. A script finds it by its `number`, from 1. The engine works that out when the remark is read, on the version that the person saw, or in a scene on the
current one. It is left out when it can't tell.

**`remark view` looks from where the person stood.** It draws what the `view` names through its `camera` and in its `pose`, 1,280 pixels on the longer side and in the shape of the remark's picture, or 16:9 if there is none. No marks are drawn, but their percentages hold for this picture. So two versions can be laid side by side.

- For a model, `version` is the current one if left out. A scene is drawn as it is now, and `version` is `bad_input`.
- `close` cuts out the part around all marks, and `mark` the part around one. The direction and the camera's place are the same, and the cut-out is as large as the whole picture would be. It has its shape, holds the marks with half their size around them, is at least a quarter as high as the whole view, and stays inside it. `box` says which part it is, in percent.
- A clip that this version doesn't have leaves the model at rest, and `notes` says so.
- A remark whose `view` is missing or has no `camera`, and `close` without marks, are `bad_input`. `next` is the call that draws the model or scene otherwise.
- Nobody's hold on the remark changes, and nothing in the pack.

`changed` says what is different now from what the person saw, in one line each. It is left out when nothing is. At most 20 lines: with more, the last one counts the rest. These count, and nothing else:

- The model in the `view` has another current version than the one seen. The line has both numbers, and the current one's note, cut at 200 characters.
- In a scene, the current version of a model that was picked or pointed at was made after the remark's `createdAt`. One line for each model, with the number and the note as above.
- The scene, the model or its version, or a copy that was picked or pointed at, is gone. For what is gone there is only this line.
- A part pointed at isn't in the model's current version. The line has its name.
- `picture` is there, but the file is gone.

## Reviews

```text
review start ¹models? set? effects? mode?: ready|blockout = ready scope? stills?: bool mount?: still|moving by?: agent|person|off          listed, job
  → { id?, by, rubric?, scope?, items: [{ number: int, id?, name, version, brief?, triangles?, materials?, size?, lastFindings?: [text], measured?: [text], needsFace?: true, stills?, views: [text] }], settled?: [Verdict],
      notShown?: [{ view, items: [text], next }], next? }
  Models, or `effects` of one `set`: the same review with an effect where a model would be.
review view ¹review ²items ³view                                               no pack, read  → { id, view, shown: [text], notShown?: [text], next? }     With the picture.
review submit ¹review verdicts: [{ item, verdict: ready|revise, defects?, previous?: [{ finding: int, status: fixed|present }], face? }] independent?: bool     listed, no pack, write. Items: verdicts
  → { summary: [text], items: [Verdict], waiting?: int, next? }
review approve ¹review ²items? defects?                                        no pack, a person's, write → as review submit
review list ¹pack?                                                            pack may be left out, read → { total, items: [{ id, by, owner, createdAt, pack: Named, items: [text] }] }
    Verdict { id?, name, verdict: ready|revise|unavailable, version?, status?, defects: [text], face?, reviewer?, checks?, reason?, next? }
```

**A verdict needs its picture.** In `review submit`, an item whose sheet is gone or can't be read gets the verdict `unavailable`, whatever was sent for it, with words in `reason` and the `review start` that draws it anew as `next`. Nothing is saved for it, it goes on waiting, and
the other items are taken. This doesn't hold for the person, who has the model itself in the app: `review approve` works without the sheet.

`reason` is `changed` when the model has another version now, `inputs` when its brief or references are others, `earlier` when a verdict on the same version counts again, and otherwise words.

**A verdict stands** as long as the version, the brief, what the model must meet, the pack's style and the references are the same. `review start` then puts the model in `settled`, with that verdict and `earlier`, and asks nobody. A verdict that comes in for a model that has changed since, `changed` or `inputs`, isn't saved: `next` starts a new review.
The person's verdict also stands against one of an agent whose review was open at the time: `review submit` then answers the person's, with `earlier`, and saves nothing.

## Claims, jobs and settings

```text
claim take ¹models? scenes? modules? note?                                       write → { total, items: [{ kind: pack|model|scene|module, id?, name, note?, until }] }
claim release ¹models? scenes? modules?                                          pack may be left out, write → { released: int }
claim list ¹pack?                                                             pack may be left out, read → { total, items: [Claim] }
  Without anything named, `claim take` takes the whole pack, and `claim release` ends all of the caller's claims in the pack, or everywhere without a pack.
    Claim { owner, pack: Named, wholePack?: true, models?: [text], scenes?: [text], modules?: [text], note?, until }
job wait ¹job waitSeconds? = 45                                               listed, no pack, read → what the job's operation answers
job show ¹job                                                                 no pack, read → the same, or where it stands
job list ¹pack? state? owner? from?                                            pack may be left out, read → Page<Job>
job cancel ¹job                                                               no pack, write → Job
    Job { id, operation: the command, label, owner, state, createdAt, startedAt?, finishedAt?, progress?, done?: int, total?: int, saved?: [{ id, name, version: Version }], error? }
settings                                                                      no pack, read → { reviewBy: agent|person|off, profile: { name?, website?, license?, about? } }
settings set ¹name ²value                                                     no pack, a person's, write → as settings     `review-by`, `name`, `website`, `license` or `about`.
```

A job that still runs is `{ job, state, elapsed, progress?, ahead?, next }`.

**A job that ended halfway**, `cancelled`, `interrupted` or `failed`, says in the `details` of its error what became of every item, in the order given:

- `saved`: `[{ id, name, version: Version }]`, what is in the pack now. It stays there.
- `unsaved`: `[{ id?, name, error? }]`, all the others: the one it was at, those it didn't come to, and those that had failed by themselves before, with their `error`.

Either is left out when it would be empty. An operation that is all or nothing has neither, since nothing was changed, and nor does a job that worked on one thing. `next` says to send what is in `unsaved` as a new request: the same `requestId` gives the same error again if anything was saved.
`job list` has `saved` beside the job, and its `error` has no `details`.

## Commands that aren't operations

| Command | Answer |
| --- | --- |
| `tools [WORDS]`, `guide [TOPIC] [FILE]`, `open [PACK]`, `setup CLIENT`, `mcp`, `stop [--force]`, `version` | [On the command's page](command.md#commands-that-arent-operations). `setup` writes a path that is still right after an update: the program as the person starts it, such as the AppImage's own file or the link in `PATH`, never the folder of one version or one that is there only while the program runs. If there is none, `note` says to run `setup` again after an update |
| `status` | `{"running":bool,"library","version"?,"pid"?,"callers"?:int,"jobs"?:{"running":int,"latest":[Job]}}` |
| `doctor` | The checks are `Automodel`, `Library`, `Settings`, `Engine`, `Renderer` (whether it can draw) and `Godot`, with its version in `detail`. Godot isn't required: without one that [the check](releases.md#checked-in-godot) can use, its `ok` is false and `next` says what to do, but the `ok` of the whole answer and the exit code go by the others |
| `engine` | Runs the engine here until it is stopped |
| `library convert FOLDER [--to FOLDER] [--plan] [--progress]` | [Converts](../format-2/conversion.md) a library of format 1: `{"library","packs":int,"leftOut":[{"id","name","leftOut":[text]}],"failed":[{"id","problem"}],"already"?:[{"id","name"}],"projects"?:[{"id","name","packs":int}],"older"?:int,"sort"?,"bytes":int}`, as in [its report](../format-2/conversion.md#the-report). Exit code 8 when a pack failed; one that does without something is no failure. The old one is only read: `FOLDER` is the folder with `packs/` in it, and `settings.json` and `profile.json` are taken from the folder above it, if they are there. The new one is `--to`, or else [the library](README.md#folders-and-variables), and must not be there, be empty or be [a library of format 2](../format-2/conversion.md#into-a-library-in-use); anything else is a `conflict`. `bytes` is the size of the new files together, also of those that share their contents with old ones. `--plan` and `--progress` are [below](#before-and-during-a-conversion) |

### Before and during a conversion

`library convert FOLDER --plan` says what a conversion would do, and writes nothing, not even the folder of the new library: `{"library","packs":int,"bytes":int,"freeBytes":int,"shares"?:true}`. It refuses what the conversion itself refuses, with the same errors.

- `packs` is how many would come, also those whose `pack.json` can't be read. `already?` is how many are in the new library and wouldn't.
- `bytes` is the size of what would come: the packs and the backups of deleted packs that aren't in the new library yet.
- `shares` is `true` when files share their contents with the old ones there, and is left out otherwise. Then `bytes` says nothing about the room they take.
- `freeBytes` is the room that the user has left where the new library goes.
- Without `shares`, a conversion that has less room than `bytes` ends with `failed` before the first pack.

`--progress` writes a line of JSON to stderr before each pack, and one at the end. The answer stays the same.

```json
{"done":0,"total":2,"failed":0,"name":"Every field"}
{"done":1,"total":2,"failed":0,"name":"An older pack"}
{"done":2,"total":2,"failed":0}
```

`done` counts the packs that are through, `failed` those of them that couldn't be converted, and `name` is a pack that comes now. Several can come at once; then it is the one that began last. Packs whose `pack.json` can't be read are in `done` and `failed` from the first line on. Each line is written at once. A line on stderr that doesn't start with `{` isn't progress. With `--plan` there is none.
