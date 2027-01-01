# Remarks, format 2

A remark is what a person says about a pack from the app, with the answers to it. Each is a file of its own in
[the pack's folder](pack.md#the-folder): `remarks/<id>.json`, and `remarks/<id>.png` with what the person drew on, if `picture` is there.
[`remark.schema.json`](remark.schema.json) is the JSON Schema (draft 7) of the first.

`pack.json` doesn't mention remarks, and changing one doesn't change the pack's `updatedAt`. Backups carry them.

| Field | Type | |
| --- | --- | --- |
| `id` | ID | As in the file's name |
| `createdAt`, `updatedAt` | time | |
| `state` | `waiting`, `answered`, `done` | |
| `text` | up to 4,000 characters | What the person said. Empty only if there are marks |
| `view?` | object | What the person looked at: `kind`, `scene` or `model`; its `id`; its `name` then; `version?`, of a model; `camera?`, [as in a scene](pack.md#cameras); `pose?`, of a model alone: `clip` and `seconds`, the moment of an animation that it was held in, [as an object's](pack.md#objects) |
| `marks` | list, up to 60 | [Marks](#marks) |
| `picks` | list, up to 60 | What was selected: `model`, an ID; `name`, the model's then; `object?`, the copy in the scene |
| `picture?` | `true` | |
| `takenBy?`, `takenAt?` | up to 200 characters, time | The agent that works on it, and since when. Both or neither |
| `answers` | list, up to 100 | Oldest first: `by`, `at`, and `text`, 1–4,000 characters |

`by` is `person` for the person, exactly. Anything else is an agent's name, and no agent may be called `person`. IDs in a remark may name something that is gone, which is why the names
are there too. Remarks are listed oldest first, by `createdAt`.

`pose` is there when the person stopped an animation, also at its first moment. Without it the model was at rest. The clip is one of the `version` in the view, so a later version may have none of that name.

## Marks

Positions are in **percent of the picture**, across from its left edge, then down from its top.

| Field | Type | |
| --- | --- | --- |
| `mark` | whole number | Its number, from 1, in the order they were drawn |
| `kind` | `box`, `circle`, `arrow`, `note` | |
| `color` | `red`, `yellow`, `blue`, `white` | |
| `text?` | up to 1,000 characters | |
| `box?` | `[left, top, right, bottom]` | Of a `box`, and the box around a `circle` |
| `from?`, `to?` | `[across, down]` | An `arrow`'s start, and the point it shows |
| `at?` | `[across, down]` | Where a `note` is |
| `place?` | `[x, y, z]` | The point it hangs on, in metres, to 4 decimals: at an arrow's `to`, a `note`'s `at`, the middle of a `box` or `circle`. Left out when nothing is there |
| `pointsAt?` | list, up to 8 | What is under it: `name`, the model's; `parts`, up to 8 names of GLB nodes; `object?`, the copy in the scene; `place?` |

`place` is in the space of what the `view` shows: the scene's own, or the model's own. With a `pose`, it is where the point was at that moment.

In `pointsAt` the likeliest comes first: the model that the mark most probably means, and in `parts` the part. In a scene, the first item has a `place` too, if the mark has one: the same point in
that model's own metres, without the position, rotation and scale of the copy. It is saved because the copy may have moved, or be gone, when an agent reads the remark.

## Who does what

| What happens | `state` | `takenBy`, `takenAt` | `updatedAt` |
| --- | --- | --- | --- |
| The person makes a remark | `waiting` | none | now |
| An agent takes it | stays | that agent, now | stays |
| An agent lets go of it, or is gone | stays | removed | stays |
| An agent answers | `answered`, or `done` if there is nothing to look at | removed | now |
| The person writes back | `waiting` | stay | now |
| The person marks it done, or opens it again | `done`, or `waiting` | removed | now |
| The person approves the model | `done` | removed | now |

- A remark is free while it is `waiting` and nobody has taken it. The engine gives a free remark to one agent only, when it asks for one or reads
  one whole. Listing remarks takes none.
- An agent keeps what it took for 30 minutes after its last call to the engine. The engine then removes `takenBy`, so somebody else can have the remark.
  As an engine often ends after one call, it keeps the time of each holder's last call in `work/`. Where that is missing, `takenAt` counts.
  Any agent may still answer it.
- `answers` only grows. Everything else but the fields above never changes. With 100 answers a remark is full.
- Only the person makes, reopens and deletes remarks.
- Approving a model closes every remark whose `view` is of that model, whichever of its versions, and that isn't `done` yet. The engine does it in the same step as the approval, from the window
  as with `review approve`. An agent's verdict closes nothing, and taking an approval back opens nothing: only undoing it does.

What has changed since a remark was made isn't in its file. The engine works it out [when an agent reads one](../contract-2/operations.md#remarks).

A file that isn't JSON, doesn't fit the schema or has another `id` than its name is skipped and stays. If `picture` is there and the PNG
isn't, the remark is shown without one.
