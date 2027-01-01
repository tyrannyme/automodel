# Between the window and the engine

This page lies between Automodel's own parts: the window a person works in, and the engine. Nothing outside may rely on it, and it can change with any version. The command and MCP offer none of these calls; there, their names are `bad_input`.

The window is a caller like any other: it connects, and the engine lives while it is open. It reads and changes the library through the engine alone, except that it loads models and pictures from the pack's folder to draw them.

What the person does counts as done by `The person`. Nobody else can go by that name, and the claims of agents don't stop it.

| Call | Input | Answer |
| --- | --- | --- |
| `window_watch` | `since?` | What changed since that answer |
| `window_packs` | | Every pack, as `pack list` has them, `damaged` ones, and the `library`'s folder. Older copies are there too, with `olderOf`, the ID of the one in front. `project` is `{ id, name }`, or `none` for No project, and missing while nobody has decided |
| `window_pack` | `pack`, `wait?` | `pack`: the whole `pack.json`; `folder`; `remarks`, whole; waiting `reviews`; `claims`; `changes?`, [what agents did](#what-agents-did); `states?`, as `pack states` has them, but all |
| `window_convert` | `from?`, the older library's folder, or `seen?` | `coming?`, `projects?`, `older?`, `sort?`, `report?`: [packs of an older library](#packs-that-are-still-coming) |
| `window_change` | `pack`, `changes` | `undo` |
| `window_undo` | `pack`, `change`, an ID, `again?` | `change`, `kept?`, `already?` |
| `window_judge` | `pack`, `model`, `version`, `verdict`, and `why` with `revise`. For several at once, `models` holds a `model` and `version` each | `undo` |
| `window_remark` | `pack`, `act`, … | `remark` |
| `window_capture` | `pack`, `scene`, `picture`, `shot?`, `name?` | `capture` |
| `window_call` | `name`, `input` | Runs one of [the operations](operations.md) for the person |

None of them has the limit of 100,000 characters.

## What changed

`at` in the answer is what the next `since` says. `packs` and `remarks` hold the IDs of packs that changed, or whose remarks did. `reviews`, `settings` and `claims` are `true` when they changed, and so is `projects`, the list that all Auto tools share, whichever of them changed it. A sort has each pack that it moved in `packs`. `jobs` holds those under way.
`all` is `true` when the engine doesn't know `since`, as after it was started again: read everything anew. The window's own changes are in the answer too.

## Packs that are still coming

`window_convert` with `from` begins [a conversion that goes pack by pack](../format-2/conversion.md#pack-by-pack), and answers `{"coming":{"left":294,"failed":0}}` as soon as `window_packs` has them all. Beside `coming` it has what the first sort did, as `report` has it later: `projects?`, `older?` and `sort?`, so the person can take it back at once. The same call again, with the same `from`, answers how far it is. Another `from` meanwhile is `conflict`.

- **In `window_packs`** such a pack has `coming: true`, and everything else as it will be once it has come: name, counts, date, project, `olderOf`. `window` has `path` beside `cover`, or beside `model` and `version`: the full path of the PNG or the GLB in the old folder, only to be read.
- **What needs the pack brings it first**, `window_pack` as well as any operation of the person or an agent, and then answers as always. It waits for this one pack only. `pack sort` and `pack unsort` don't need it, and neither does a list of packs. `remark list` without a pack brings those with waiting remarks first.
- With `wait: false`, `window_pack` puts a pending pack first and answers `{"coming":true}` at once. A later choice goes first while copies already under way finish. When the ID turns up in `window_watch.packs`, ask again for the pack or the reason it failed. A pack already here answers as usual.
- **The order**: what somebody needs, then packs with waiting remarks, then as `pack list` has them. All of it gives way to what the person and agents do.
- **`window_watch`** has `coming: { left, failed, waits?, shares? }` in every answer while packs are coming, and once more with `left` 0 when the last is through. `packs` has each one that came or failed. `waits` is a sentence for the person: the old folder can't be reached, or the disk is full. It goes on by itself when that is over. `shares` is `true` when the copies share their contents with the old files and take almost no room.
- One that failed is in `damaged` of `window_packs`, with its `problem`, until it is brought again. The others don't wait for it.

**What came of it** is for the person to see once, also when the last pack came while no window was open. `window_convert` without `from` begins nothing and answers how things are: `coming` while packs are coming, and after that `report`, or neither.

- `report` is what [`library convert`](operations.md#commands-that-arent-operations) would have answered, without `library` and `bytes`: `packs`, `leftOut`, `failed`, `already?`, `projects?`, `older?`, `sort?`.
- `{"seen":true}` says that the person has seen it. The answer is `{}`, also when there was none, and there is no `report` from then on. A new conversion takes an old one away too.

## Changing a pack

`changes` holds steps, done in order: `{"at":["scenes","…","objects","…","position"],"was":[0,0,0],"now":[1,0,0]}`.

- `at` leads to a value: names of fields, and the `id` of an item where there is a list.
- `was` is what is there, or absent when nothing is. When something else is there, the answer is `conflict`. The order of fields doesn't matter.
- `now` is what will be there, or absent to remove it. `index` says where in its list a new item goes; it goes last without.
- A list of plain values, such as `tags`, is replaced whole.
- It is all or nothing, and the pack must be valid afterwards.

`undo` in the answer holds the steps that lead back, in their order, including those the engine added. Sent as `changes`, they answer with the steps that do it again.

**What it can change:** the fields of a pack, a model, a scene and what is in a scene. Under a model's versions that is `ready` alone. Models, scenes, shots and other things of a pack are added by their operations, and removed and put back by `pack_remove` and `pack_put_back` through `window_call`.
`updatedAt` stays when only `favorite` or `cover` changes.

A step may also set the status of a remark, `at` `["remarks", ID]`, but only as the `undo` of an approval has it: `state`, `updatedAt`, `takenBy` and `takenAt` together. For all else there is `window_remark`.

**What goes along with an object that is removed:** effects attached to it, `attached` of objects that hung from it, and its group if it was the last in it.

## What agents did

The engine keeps what each call or job of an agent did to `pack.json`, so that the person can take it back as one step, also after the engine was started again. A job that saves many times is one step, also when it broke off halfway.
`changes` of `window_pack` holds them, oldest first:

| Field | |
| --- | --- |
| `id`, `at` | The step's own ID, and when it last changed the pack |
| `by`, `what` | The agent, and the operation by its tool's name, `model_build` |
| `undone?` | `true` once it is taken back |
| `total` | How many things it touched |
| `touched` | A row for each model, scene, note and so on, at most 300, and one for the pack's own settings |
| `bytes` | What the record takes on the disk |

A row has `in`, the list in `pack.json`, or `pack`, and otherwise the item's `id`. For an item that is `new` or `gone`, `how` says so, with its `name`. `version` is what a model got. `keys` names the fields that changed.
In a scene, `objects`, `lights`, `groups` and the other lists have the IDs of what changed, 500 each at most, `total` how many there are, and `added` and `removed` how many of those came and went.

**What counts.** Everything in `pack.json` but `project` and `olderOf`, which `pack unsort` takes back, `updatedAt`, `checkpoint`, `captures`, `films` and `releases`: a picture, a film or a release takes nothing from the person, and is removed by itself. What agents answer to remarks isn't in it either. What the person does is never here, also not what they do through `window_call`: the window has its own `undo` for that.

**`window_undo`** takes back one step, whether it is the last or not. With `again`, it does it once more. `change` in the answer is the step as `changes` now has it. `already` is `true` when there was nothing to do, as it is taken back already, or not.

- What somebody changed since stays as it is, and so does what something else needs by now. `kept` names those, each with `at`, as in `changes` of `window_change`, `name?`, and `why`: `changed` or `used`. The rest is taken back. If nothing can be, the step isn't `undone`.
- A version that the person approved stays the current one.
- A model that had versions before keeps the new one in its list, and the old one is the current one again. A model that had none is planned again.
- If the pack wouldn't be valid without the step, the answer is `conflict` and nothing changes.
- A job that builds on what is taken back meanwhile ends with `conflict`.

Each pack keeps its last 50 steps, or fewer when they take over 8 MiB together, but always the last one. For one that is gone, the answer is `not_found`.

**Looking isn't a change.** [What only draws](operations.md#scenes) makes no step, and nothing an agent does moves the person's own camera or changes what they have selected.

## Judging

`verdict` is `ready`, `revise` or `none`, on the version the person saw. The engine fills in `key` and `briefKey` of the review.

- `ready` marks the version ready, makes it the model's current one and adds an approving review by the person. It also closes the model's open remarks, [as that page says](../format-2/remarks.md#who-does-what).
- `revise` takes `ready` away and adds a review with `why` as its defect. `current` stays: an agent may have saved a newer version since.
- `none` takes the approval back: `ready` goes, and so does every approving review of that version, also an agent's, as one that stays would count again.

`undo` in the answer leads back from all of it, the remarks it closed too: sent to `window_change`, it takes the approval back and opens them again in one step. There is one step with `at` `["remarks", ID]` for each remark closed, so a window can say how many. When something else happened to one of them since, the answer is `conflict` and nothing is undone. To open a single one, use `reopen`.

If an open review waits for the person's verdict on this version, it gets it, and the model leaves that review.

## Remarks

`remark` is the remark's ID, except where it is said. [The page on remarks](../format-2/remarks.md) says what follows for `state` and `takenBy`; the engine sees to it.

| `act` | Takes | Does |
| --- | --- | --- |
| `make` | `remark` with `text`, `view`, `marks`, `picks`; `picture?`, the path of a PNG | Saves a new remark |
| `write back` | `text` | Adds an answer by the person. It waits for an agent again |
| `done`, `reopen` | | Closes it, or lets it wait again |
| `delete` | | Removes it and its picture. A window that offers to undo that keeps both |
| `put back` | the whole `remark`; `picture?` | Puts a deleted one back. `conflict` when it is there |
| `restore` | `to`, the whole remark as it was; `was`, the `updatedAt` it has now | Undoes `write back`, `done` and `reopen`. `conflict` when something else happened to it since |

## Pictures of what the person sees

`window_capture` adds a picture that the window took to the pack's captures. `picture` is the path of a PNG. The engine copies it, and the window deletes its own file afterwards.

- `capture` in the answer is the new item as `pack.json` has it: `id`, `scene`, `createdAt`, and `shot` and `name` if they were given.
- `scene` is the scene it shows. `shot` is one of that scene, only if the picture was taken through it as it is saved. Either is `not_found` when it isn't there.
- A file that isn't a PNG or is larger than [a capture may be](../format-2/pack.md#limits) is `failed`, and nothing is saved.
- The scene, its camera and `cover` stay as they were. Without a chosen `cover`, the new picture stands for the pack if the scene has objects. See [how the window chooses a picture](../format-2/pack.md#packjson).
- To undo it, `pack_remove` takes the capture out through `window_call`, and `pack_put_back` brings it back.
