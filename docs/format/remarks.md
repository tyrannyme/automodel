# Remarks on disk

A remark is what a person says about a pack from the app, with the answers to it. Each is a file of
its own in [the pack's folder](pack.md#the-folder):

| File | What |
| --- | --- |
| `remarks/<id>.json` | The remark. [`remarks.schema.json`](remarks.schema.json) is its JSON Schema (draft 7) |
| `remarks/<id>.png` | The view the person drew on, with the marks in it. Only if `picture` is `true` |

A remark isn't mentioned in `pack.json`, and changing one doesn't change the pack's `updatedAt`.
Backups carry remarks, and a restored pack has them too.

```json
{
 "text": "The door is too low.",
 "view": {
  "kind": "scene",
  "sceneId": "00000001-0003-4000-8000-000000000001",
  "scene": "Garden"
 },
 "marks": [
  { "mark": 1, "kind": "box", "color": "red", "box": [30, 20.5, 60, 80] }
 ],
 "picks": [],
 "id": "00000001-0015-4000-8000-000000000001",
 "createdAt": "2026-01-02T03:20:00.000Z",
 "updatedAt": "2026-01-02T03:22:00.000Z",
 "state": "answered",
 "picture": true,
 "readBy": "agent",
 "answers": [
  { "by": "agent", "at": "2026-01-02T03:22:00.000Z", "text": "It is 10 cm taller now." }
 ]
}
```

## Fields

A field with a `?` can be missing. Text is kept without spaces around it.

| Field | Type | |
| --- | --- | --- |
| `id` | UUID | The same as in the file's name |
| `createdAt` | time | Never changes. Remarks are listed by it |
| `updatedAt` | time | [When something was last said or the state was set](#who-may-change-what) |
| `state` | `waiting`, `answered`, `done` | [States](#states) |
| `text` | up to 4,000 characters | What the person said. Empty only if there are marks |
| `view?` | object | What the person looked at |
| `marks` | list, up to 60 | [Marks](#marks). May be empty |
| `picks` | list, up to 60 | What was selected: `modelId`, `model`, the model's name then, and `objectId?`, the copy in the scene |
| `picture` | boolean | |
| `readBy?` | text, up to 200 | The agent that last read it whole. Missing while nobody has |
| `answers` | list, up to 100 | Oldest first: `by`, up to 200 characters, `at`, a time, and `text`, 1–4,000 characters |

`by` is `person` for the person, exactly. Anything else is an agent's name. No agent may be called `person`.

`view` is one of these. The names are the ones of that moment, up to 200 characters, so a remark can
still be read when its scene or model is gone. An ID may name something that is gone.

| `kind` | Other fields |
| --- | --- |
| `scene` | `sceneId`, `scene` (its name), `camera?` |
| `model` | `modelId`, `model` (its name), `revisionId?` (the version shown), `camera?` |

`camera` has `position` and `target` in metres, `projection` (`perspective` or `orthographic`), `fov` in vertical
degrees and `viewHeight?` in metres, all [as in a shot](pack.md#shots).

### Marks

Every position is in **percent of the picture**: across from its left edge, then down from its top. They
don't depend on the picture's size. 0 is one edge and 100 the other. The app rounds them to one decimal.

| Field | Type | |
| --- | --- | --- |
| `mark` | whole number | Its number, from 1, in the order they were drawn |
| `kind` | `box`, `circle`, `arrow`, `note` | |
| `color` | `red`, `yellow`, `blue`, `white` | A reader takes any text up to 20 characters |
| `text?` | up to 1,000 characters | Its own words. The app allows 300 |
| `box?` | `[left, top, right, bottom]` | Of a `box`, and the box around a `circle` |
| `from?`, `to?` | `[across, down]` | An `arrow`'s start, and the point it shows |
| `at?` | `[across, down]` | Where a `note` is |
| `pointsAt?` | list, up to 8 | What is under it: `name`, the model's name; `parts`, up to 8 names of GLB nodes; `instanceId?`, the copy in the scene |

## States

| State | Means | Who acts next |
| --- | --- | --- |
| `waiting` | The person said something that nobody has dealt with | an agent |
| `answered` | An agent answered | the person looks |
| `done` | Settled | nobody |

| What happens | `state` becomes | `answers` | `readBy` | `updatedAt` |
| --- | --- | --- | --- | --- |
| The person makes a remark | `waiting` | empty | missing | now |
| An agent reads it whole | stays | stays | the agent's name | **stays** |
| An agent answers | `answered`, or `done` if there is nothing to look at | one more | stays | now |
| The person writes back | `waiting` | one more | removed | now |
| The person marks it done, or opens it again | `done`, or `waiting` | stays | removed | now |
| The person deletes it | the files go | | | |

Any state can follow any other. An answer to a remark that is `done` makes it `answered` again. An agent
that reads a remark again under the same name changes nothing.

### Who may change what

- `id`, `createdAt`, `text`, `view`, `marks`, `picks`, `picture` and the PNG never change.
- `answers` only grows. Nobody edits or removes an answer. With 100 of them the remark is full, and the
  person goes on in a new one.
- Only the person makes, reopens and deletes remarks. Agents answer, set `readBy`, and may set `done`
  with an answer.

The files don't enforce this: a program that writes for an agent has to.

## Changing a remark

Use [the pack's lock](library.md#locks), the one that `pack.json` has. The app and the engine both write
remarks, so this is what keeps two answers from replacing each other:

1. Take the pack's lock, and check the formats of the library and the pack.
2. Read `remarks/<id>.json` now, even if you have read it before.
3. Change what you came to change in what you read. Add an answer to the end of the list you just read.
4. Write the whole file [beside its place and rename it](library.md#writing-files). It is a record:
   indented by 1 space, with a line end.
5. Release the lock.

For a new remark with a picture, write the PNG first, then the JSON. It is a PNG of up to 30 MB. To delete one,
delete the JSON first, then the PNG.

**Never edit the file in place.** CatKit reads all of a pack's remarks and keeps them until the
modification time of the `remarks/` folder changes, in nanoseconds. A rename into the folder changes it.
Writing into a file that is there doesn't, and nobody would see the change.

Keep the fields you don't know, in the remark and in everything in it. CatKit does.

### Reading

Take the files of `remarks/` whose name is an ID and `.json`. Skip one that isn't JSON, doesn't have
the shape of the schema, or has another `id` than its name. CatKit leaves such a file where it is and
doesn't show it. No lock is needed. Without a `remarks/` folder there are none. Lists have the oldest first, by `createdAt`.

If `picture` is `true` and there is no PNG, show the remark without one.

## Learning of a new one

A remark is new to agents while its `state` is `waiting` and it has no `readBy`. There is no signal on
disk: a waiting reader looks again and again. The engine looks every 400 ms, for up to 45 seconds a call,
at all packs or one. The folder's modification time tells you cheaply whether to read again.

A reader that found one sets `readBy` when it reads the remark whole. Listing remarks doesn't count.
Two agents that wait may both get the same remark. The name in `readBy` is then the last one's, so look at `answers` before you
act.

The app's window doesn't look at the disk. [Tell it](library.md#telling-the-window) after you change a remark, or it
shows the old one until the pack is opened again or something else in it changes.
