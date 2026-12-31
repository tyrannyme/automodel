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
| `view?` | object | What the person looked at: `kind`, `scene` or `model`; its `id`; its `name` then; `version?`, of a model; `camera?`, [as in a scene](pack.md#cameras) |
| `marks` | list, up to 60 | [Marks](#marks) |
| `picks` | list, up to 60 | What was selected: `model`, an ID; `name`, the model's then; `object?`, the copy in the scene |
| `picture?` | `true` | |
| `takenBy?`, `takenAt?` | up to 200 characters, time | The agent that works on it, and since when. Both or neither |
| `answers` | list, up to 100 | Oldest first: `by`, `at`, and `text`, 1–4,000 characters |

`by` is `person` for the person, exactly. Anything else is an agent's name, and no agent may be called `person`. IDs in a remark may name something that is gone, which is why the names
are there too. Remarks are listed oldest first, by `createdAt`.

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
| `pointsAt?` | list, up to 8 | What is under it: `name`, the model's; `parts`, up to 8 names of GLB nodes; `object?`, the copy in the scene |

## Who does what

| What happens | `state` | `takenBy`, `takenAt` | `updatedAt` |
| --- | --- | --- | --- |
| The person makes a remark | `waiting` | none | now |
| An agent takes it | stays | that agent, now | stays |
| An agent lets go of it, or is gone | stays | removed | stays |
| An agent answers | `answered`, or `done` if there is nothing to look at | removed | now |
| The person writes back | `waiting` | stay | now |
| The person marks it done, or opens it again | `done`, or `waiting` | removed | now |

- A remark is free while it is `waiting` and nobody has taken it. The engine gives a free remark to one agent only, when it asks for one or reads
  one whole. Listing remarks takes none.
- An agent keeps what it took for 30 minutes after its last call to the engine. The engine then removes `takenBy`, so somebody else can have the remark.
  As an engine often ends after one call, it keeps the time of each holder's last call in `work/`. Where that is missing, `takenAt` counts.
  Any agent may still answer it.
- `answers` only grows. Everything else but the fields above never changes. With 100 answers a remark is full.
- Only the person makes, reopens and deletes remarks.

A file that isn't JSON, doesn't fit the schema or has another `id` than its name is skipped and stays. If `picture` is there and the PNG
isn't, the remark is shown without one.
