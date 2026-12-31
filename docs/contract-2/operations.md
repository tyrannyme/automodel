# The operations, version 2

Every operation: its command, its input and its answer. [What callers can rely on](README.md) has the rules for all of them.

**Reading the shapes.** `name?` can be left out. `a|b` is one of these texts. `text`, `int`, `number`, `bool`, `[item]` a list, `[x, y, z]` a position or angles. `= 3` is what counts when it is left out. `null` in an input takes a setting away.
The words of a command fill the fields marked with `¹`, `²` in that order. **Items** names the list whose fields [work as flags](README.md#one-or-many), and a mark inside its braces is on a field of the item.
A `size` is along X, Y and Z, with Y up. The measured `geometry` keeps the axes of [acceptance](../format-2/pack.md#acceptance): Z up. An input takes a colour's hex digits in either case.
[operations.json](operations.json) says the same for programs, with ranges, limits and every description, and a test holds the two together.

Every operation takes `pack`, but for those that say *no pack*. Renders, builds and releases are [jobs](../contract/engine.md#jobs) and also take `waitSeconds?`. Those that run scripts take `timeoutSeconds?`. Both stand beside the other fields and have nothing to do with each other: the first is how long this call waits before it answers with where the job stands, at most 45, and the second is how long a script may run, 180 unless given and 600 at most. A job that a call stopped waiting for goes on. *Listed* ones are in an MCP client's list, the others are found with `find_tools`.
An operation that writes a file outside the library takes `overwrite?: bool`.

Shapes used below:

```text
Named      { id, name }
Version    { id, number }
Checks     { status: pass|fail|unavailable, errors: [text], notes?: [text], reason?: text, next?: text }
Budget     { triangles: int, source: model|pack|default }
Camera     { position, target, projection: perspective|orthographic, fov, viewHeight? }
Bounds     { min: [x, y, z], max: [x, y, z] }
Provenance { author?, license?, sourceUrl? }
Acceptance as in the format, without null
Film       as `film` in the format, with models and objects by name or ID
Page<X>    { total: int, items: [X], next?: text }
```

## Packs

```text
pack list ¹query? from?                                       listed, no pack, read
  → Page<{ id, name, models: int, ready: int, planned: int, favorite?, updatedAt }>
    and { library: file, damaged?: [{ id, problem, next? }] }
  Counts of models here and in `pack status` and `pack check` leave out those that are only for scenes. `model list` has them, with their `role`.

pack show ¹pack query? fullStyle?                                        listed, read
  → { id, name, style, triangleBudget: Budget, noTextures?, release: { license?, notes?, keepPartNames?, fbx?, scene?: Named },
      world?: { scene: Named, shot: Named, at }, checkpoint?, palettes: [Named], modules: [{ name, summary, importers: int, outdated?: int }],
      effectSets: [{ name, effects: int }], skies: [Named], references: Page<{ id, name, note, model?: Named }>, documents: Page<{ id, name, note, type, pages }>,
      models: Page<{ id, name, status, folder?, role?, brief? }>, scenes: Page<{ id, name, objects: int }>, captures: Page<{ id, name? }>, notes: int,
      colourStarts?, profile?, next? }
  Each page has what fits: at most 40 of a kind, and the whole answer is at most 60,000 characters. A page's `next` is the `list` of its kind, which goes on
  where the page ended; documents are in `reference list`. For models, unfinished ones and the last changed come first here, and `next` is `model list` from its start.
  `query` keeps what has that text in its name, tags or folder, and shows a model's brief and a reference's note.
  `style` is cut at 4,000 characters, unless `fullStyle` is given. Then the answer's own `next` is the call for all of it.

pack create ¹name style? triangleBudget? noTextures? license?       listed, no pack, write
  → as pack show. A new pack has no scene.

pack edit ¹pack name? style? triangleBudget?|null noTextures? favorite? license?|null releaseNotes?|null keepPartNames? releaseFbx? releaseScene?|null
          world?: { scene, shot, at? }|null                    listed, write
  → { id, name, style, triangleBudget, noTextures?, favorite?, release, world? }

pack copy ¹from models? palettes? modules? effectSets?          write
  → { from: Named, items: [{ kind: model|palette|module|effectSet, id?, name, version?, already?: true }], next? }
  Items that a model needs come with it. `already`: the pack had it.

pack remove models? scenes? palettes? references? documents? skies? captures? films? notes? modules? effectSets? shots?: [{ scene, shot }]       write, all or nothing
  → { id: the removal's, items: [{ kind, id?, name }], objects?: int, next }
  `objects` counts the copies that went out of scenes. `next` is the call that puts them back.

pack put-back ¹removal?                                        write
  → { items: [{ kind, id?, name }], objects?: int, left: int }    The last removal, if none is named.

pack notes ¹pack                                              read      → { total, items: [{ id, title, text, updatedAt }] }
pack note ¹title ²text note?                                  write     → { id, title, text, updatedAt }     `note` changes that one.
pack checkpoint objective completed next issues                write     → { objective, completed, next, issues, updatedAt }

pack status ¹pack                                             read
  → { id, name, models: { total, planned, inProgress, ready }, jobs: [Job], claims: [Claim], outdated: [{ module, models: int, names: [text] }], outdatedNext?,
      reviews: [{ id, by, models: int, createdAt }], release: { version, blockers: [{ problem, models?: int }], next? } }

pack backup ¹to                                               job       → { file, bytes, leftOut?: [text] }
pack restore ¹file                                            job, no pack → { id, name, leftOut?: [text] }     Also a backup of format 1.
pack delete ¹pack confirm                                      job, a person's → { id, name, file: the backup }     `confirm` is the pack's exact name.

pack check ¹pack godot?: bool                                  listed, job
  → { ready: bool, version, last?: { version, createdAt }, models: int, readyModels: int, blockers: [Problem], warnings: [Problem], license?, releaseNotes?, scene?: Named,
      collision: { changes?: [{ id, name, before, after }], shapes: [{ shape, models: int, names: [text] }], report?: file },
      godot?: { checkedAt, checked: int, failed: int, failing: [{ id, name, why: [text] }], report?: file, changedSince: int }, next }
    Problem { problem, models?: int, names?: [text], fix? }

pack release ¹pack to? = "." version? wip? fbx? models? folder?      listed, job
  → { file, version, wip: bool, models: int, leftOut?: int, files: int, bytes: int, fbx: { made: int, reused: int, omitted?: int } }
  `models` and `folder` are for a draft (`wip`).
```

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

model build models: [{ ¹model, code, note?, palette?, references? }] preview? = true world?          listed, job. Items: models
  → { built: int, failed: int, checksFailed: int, items: [Built], sheets?: [text], next? }
  A model's whole new script, for one that is planned or has versions. [What the checks look for](checks.md).

model refine models?: [{ ¹model, edits?: [{ old, new }], code?, note?, expected?: a version's id or number, palette?, references? }]       listed, job. Items: models
             module? only?: [model] preview? = true world?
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

model inspect ¹model view? node? clip? seconds? to?                              listed, job
  → { id, name, version: Version, view, node?, clip?, seconds?, checks: Checks, geometry, layout?, world?, file? }
  `view` is perspective, front, side, back, left, top, bottom, low, review, contacts, expressions, portrait, wireframe or world.

model query ¹model code                                                       job  → { id, name, version: Version, printed, geometry }
model complexity ¹model version? compareTo? parts? = 12                         read
  → { id, name, version: Version, triangles, vertices, draws, materials, textures, imageBytes, fileBytes, size, budget: { triangles, source, over: bool }, heaviest: [{ name, triangles, vertices }], parts: int, comparison?: { version: Version, triangles, vertices, draws, materials, textures, imageBytes, fileBytes, change: { triangles, vertices, draws, materials, textures, imageBytes, fileBytes } }, warnings: [text] }
  `change` is this version's numbers less the other's.
model textures ¹model texture? to?                                             read → { items: [{ name, uses: [text], width?, height?, bytes, file? }] }
model play ¹model to?                                                         job  → { id, name, version: Version, clips: [{ name, seconds, loop, tracks, unboundTracks, move, turn, lowest, expression?, loopGap?, rootTravel?, defects }], frames: int, views: [text], file? }
model game-camera ¹models fov distances width? height? to?                      job  → { width, height, fov, distances, items: [{ id, name, version: Version }], file? }

model import ¹files model? name? folder?                                        listed, job
  → { items: [{ file, id?, name?, version?: Version, triangles?, materials?, size?, checks?, error? }] }     `model` and `name` are for a single file.
model export ¹models to format?: glb|fbx|vox = glb for?: unreal                 listed, job
  → { items: [{ id, name, file?, clip?, releaseBytes?, leftOut?: [text], error? }] }
```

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
  → { id, name, fit: Fit, objects: int, created: Page<Object without model, bounds and ground>, groups?: [{ id, name, objects: int }], look? }
    Fit { problems: int, items: [text] }
  In the order above, as before. `lights`, `particles` and `effects` replace the whole list; an item without `id` is new. `effects` need only `set`, `effect` and `position` or `attached`.
  Rotations are degrees. The pack's first scene counts if none is named, and is made, as `Scene`, if the pack has none.

    Look { preset?: studio|day|warm|dusk|night, background?, gradient?|null, sky?|null, floor?, fog?, sun?, ambient?, exposure?, post?|null }
    Each part merges into what the scene has. A preset sets everything but `sky` first. `sky` takes `{ id: name or ID, rotation?, intensity?, visible?, blur?, lightsModels? }`. A new, turned or dimmed sky moves the sun with it
    unless `sun` is in the same call. `post` starts from the defaults of the first version.

scene camera ¹scene? position? target? projection? fov? viewHeight? frame?: [object]|all view?: front|back|right|left|top|bottom focus?: object save? = true       listed, job
  → { id, name, camera: Camera, bounds?: Bounds, width, height, objects: { drawn: int, hidden?: int, framed?: int } }     With a quick picture. Without a change, what it sees now.

scene shot ¹name scene? width? = 1280 height? = 720 position? target? projection? fov? viewHeight? frame?: [object]|all view?: front|back|right|left|top|bottom
           film?: Film|null world?: true|[x, y, z]         job
  → { id, name, scene: Named, width, height, camera: Camera, world?: { at }, film?: { seconds, fps, frames, width, height, seam?, notes? } }     With a picture, or eight frames of its film.
  New, or changed: what is left out stays, and a new one starts with the scene's camera. `world` makes it the pack's world.

scene capture ¹scene? shot? width? height? format?: png|webm|gif = png to?        listed, job
  → { id, name?, type, file, scene: Named, shot?: Named, camera, bounds?, width, height, seconds?, fps?, frames?, seam?, notes?, written?: the file at `to` }

scene ground ¹scene? objects?                                                  job  → { id, name, camera, bounds?, width, height, objects: { drawn, framed? } }     With a picture of how they stand.
```

The presets, on top of `floor.show: plain`, `sun.softness: 1`, `exposure: 1`, no fog, sky or `post`:

| | `background` | `gradient` top, horizon, clouds, stars | `floor` | `sun` azimuth, elevation, color, intensity | `ambient` sky, ground, intensity |
| --- | --- | --- | --- | --- | --- |
| `studio` | `#eef0f2` | none | `#dfe2e6` | −35, 50, `#ffffff`, 2 | `#ffffff`, `#c3c4c7`, 1.3 |
| `day` | `#dce9ec` | `#82b9dd`, `#d7e8ee`, 0.35, 0 | `#cfd6d2` | −35, 50, `#fffaf0`, 2.4 | `#e6f1f8`, `#b9bdb4`, 1.2 |
| `warm` | `#e9e4e0` | `#91bbd1`, `#f5dab2`, 0.25, 0 | `#d8d2cc` | −60, 25, `#ffdca8`, 2.6 | `#f3eee8`, `#c5a982`, 1 |
| `dusk` | `#5d6b88` | `#2e4a6b`, `#f2a27c`, 0.3, 0.1 | `#6b6f80` | −75, 9, `#ffb37a`, 1.8 | `#9fb4dc`, `#6e6480`, 0.9 |
| `night` | `#172033` | `#0d1628`, `#33425f`, 0.1, 0.7 | `#333b4b` | 40, 45, `#b9ccf2`, 0.9 | `#5b709c`, `#2c3242`, 0.7 |

A new scene has `studio`, and a perspective camera at `[5.5, 4.5, 7]` that looks at `[0, 0.7, 0]` with 36 degrees.

## Pictures, documents and studies

```text
capture list ¹query? from?                                                     read  → Page<{ id, name?, type: png|webm|gif, scene?: Named, shot?: Named, seconds? }>     The pictures, then the films, each oldest first.
capture show ¹capture to?                                                      read  → { id, name?, scene?: Named, file }     With the picture. A film's file.
capture edit ¹capture name?|null cover?: bool                                  write → { id, name?, cover?: true }
reference add ¹files? captures? model? name? note?                              listed, write → { items: [{ file?, id?, name?, type?, error? }] }     Pictures, Markdown and PDF. `captures` keeps some as references.
reference list ¹query? model? from?                                            read  → Page<{ id, name, note, type: png|jpg|webp|md|pdf, model?: Named, pages?: int }>     The pictures, then the documents, each oldest first.
reference show ¹reference                                                      read  → { id, name, note, model?: Named, file }     With the picture.
reference read ¹document page? query? view?: bool                              read  → { id, name, note, type, pages: int, items: [{ page, text }], next? }     `view` adds the page's picture.
reference edit ¹reference name? note?                                          write → { id, name, note }     A document too.
study show ¹topic                                                             no pack, read → { topic, text }
study search ¹query? collection? from?                                         no pack, read
  → Page<{ id, name, description, tags?: [text], files?: [file], metadata?, collection?: Named, creator, license, sourceUrl? }>
  The library's collections, or with a `query` or `collection` its models: these have `tags`, `files`, `metadata`, as the library has it, and `collection`. At most 30 at a time.
polyhaven search ¹query? type: textures|hdris|models category? limit? previews?   no pack, read
polyhaven download ¹id type resolution?                                        no pack, write
polyhaven import ¹id model? name? resolution? preview?                          job → Built and { cached: bool, polyhaven: [use] }
```

The answers of `polyhaven search` and `polyhaven download` stay as they are, without `null`.

## Remarks

```text
remark list ¹pack? state?: waiting|answered|done|all = waiting from?             listed, pack may be left out, read
  → Page<{ id, pack: Named, state, createdAt, text, about?: Named, marks?: int, picks?: int, answers?: int, takenBy? }>
remark wait ¹pack? waitSeconds? = 45                                          pack may be left out, read → { remark?: Remark }     The oldest free one, taken for the caller. One that the caller holds already isn't free. None, and exit code 7, when time ran out.
remark show ¹remark                                                           no pack, read → { remark: Remark }     Takes it, if it is free.
remark answer ¹remark ²text done?: bool                                        no pack, write → { id, state }
    Remark { id, pack: Named, createdAt, updatedAt, state, text, view?, marks, picks, answers, takenBy?, next }     With its picture.
```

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

`reason` is `changed` when the model has another version now, `inputs` when its brief or references are others, `earlier` when a verdict on the same version counts again, and otherwise words.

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
    Job { id, operation: the command, label, owner, state, createdAt, startedAt?, finishedAt?, progress?, saved?: [{ id, name, version: Version }], error? }
settings                                                                      no pack, read → { reviewBy: agent|person|off, profile: { name?, website?, license?, about? } }
settings set ¹name ²value                                                     no pack, a person's, write → as settings     `review-by`, `name`, `website`, `license` or `about`.
```

A job that still runs is `{ job, state, elapsed, progress?, ahead?, next }`.

## Commands that aren't operations

| Command | Answer |
| --- | --- |
| `tools [WORDS]`, `guide [TOPIC] [FILE]`, `open [PACK]`, `setup CLIENT`, `mcp`, `stop [--force]`, `version` | [As before](../contract/command.md#commands-that-arent-operations) |
| `status` | `{"running":bool,"library","version"?,"pid"?,"callers"?:int,"jobs"?:{"running":int,"latest":[Job]}}` |
| `doctor` | As before. The checks are `CatKit`, `Library`, `Settings`, `Engine`, `Renderer` (whether it can draw) and `Godot` |
| `engine` | Runs the engine here until it is stopped |
| `library convert FOLDER [--to FOLDER]` | [Converts](../format-2/conversion.md) a library of format 1: `{"library","packs":int,"leftOut":[{"id","name","leftOut":[text]}],"failed":[{"id","problem"}],"bytes":int}`, as in [its report](../format-2/conversion.md#the-report). Exit code 8 when a pack failed; one that does without something is no failure. The old one is only read: `FOLDER` is the folder with `packs/` in it, and `settings.json` and `profile.json` are taken from the folder above it, if they are there. The new one is `--to`, or else [the library](README.md#folders), and must not be there or be empty. `bytes` is the size of the new files together, also of those that share their contents with old ones |

## Where everything went

| Before | Now |
| --- | --- |
| `pack_context` | `pack show`, `model show`, `scene show`, `module show`, and `scene list`, `capture list` and `reference list` for a long pack |
| `model plan-one`, `model edit-many`, `model build-many` | `model plan`, `model edit`, `model build`. `build_models` with `module` is `model refine --module` |
| `refine_model` with `code` and `rebuild` | `model build` |
| `model edit --status`, `--selected-revision-id` | `--ready`, `--current` |
| `pack forget`, `module save --remove`, `palette save` for one to go | `pack remove` |
| `palette save` without a palette | `palette list` |
| `scene manage create`, `duplicate`, `rename` | `scene create`, `scene create --from`, `scene edit` |
| `scene arrange` with `additions`, `updates`, `duplicates`, `removals` | `add`, `change`, `duplicate`, `remove` |
| `background`, `ground`, `lighting`, `environment`, `postprocessing` | `look` |
| `hdriFile`, and `scene show --include hdris` | `sky add`, `sky list` |
| `scene camera --shot` | `scene shot`. Removing one is `pack remove --shots`, with its scene |
| `reference keep` | `reference add --captures` |
| `effects read` | `effects show`, and `scene show --include look` for those of a scene |
| `model sample`, `tool`, `start`, `daemon` | Gone |
