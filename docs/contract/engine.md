# The engine and what its callers share

One engine serves a library. The command, MCP servers and the app are its clients, so what one does,
all see.

**Rely on** the first part of this page: it can be seen from outside, whichever way you call.
**Don't rely on** [the second](#between-catkits-own-parts): files, addresses and messages between
CatKit's own parts, which change with it. A replacement for the whole of CatKit needs none of it.
One that shares a library with an installed CatKit needs all of it.

## Names and IDs

IDs are UUIDs. Where an operation takes the ID of a pack, model, scene, palette, reference or
document, it takes any of these, and the first that fits counts:

1. the whole ID
2. the name, whatever its capitals. Letters that Unicode can write in two ways are the same
3. for a model, its folder and name: `props/Barrel`. The end of a longer folder path is enough:
   `wood/Barrel` for `props/wood`
4. the start of the ID, from four characters on

Two or more that fit in the same step are `ambiguous`. None is `not_found`. A name that is only
close is suggested in `candidates`, never used. Spaces around a name count.

This goes for the fields `packId`, `fromPackId`, `modelId`, `modelIds`, `models`, `model`, `onto`,
`only`, `sceneId`, `sceneIds`, `showcaseSceneId`, `paletteId`, `paletteIds`, `referenceId`,
`referenceIds`, `documentId`, `documentIds` and the values of `legend`, also inside lists and
objects. Items belong to the pack in `packId`; with `fromPackId`, to that one. Shots, captures and
skies go by name the same way. Objects in a scene, revisions, notes, jobs, reviews and remarks go by
their ID alone.

A pack whose file can't be read is still there: its ID gives `damaged`, `pack list` has it under
`unreadable`, and a name that isn't found says that it may be the unreadable one.

## Who calls

Every call has an owner: `--as`, `CATKIT_AGENT`, `shell`, or an MCP client's [own
name](mcp.md#start-and-end). Turns, claims, repeated requests and the list of jobs go by it. It is a
name, not a permission. `person`, in any capitals, is `bad_input`: remarks call the person that.

**Turns.** Model scripts share a few places, the renderer draws one thing at a time, and one model
is written by one job at a time. Whoever waits for one of these is served in turns by owner, so
fifty builds of one don't hold up the single build of another.

**Claims.** `claim` marks a pack, models, scenes or modules as an owner's. Until it ends, another
owner's writes to them are `claimed`, with the holder and note in `details`. A write touches the
models, scenes and modules that its input names. Reads, exports and new items touch none. While the
whole pack is claimed, every other owner's write to it is refused, and nobody can claim the whole
pack while another owner has a claim in it. A claim ends 30 minutes after its owner last wrote to
the item, or with `release_claims`. `shell` can't claim, as any shell has that name.

## Jobs

Operations of the kinds `model`, `render`, `review` and `build` run as jobs. Others do too when the
call has a `requestId` and changes something.

- A job's ID is `job-` and twelve hex digits. It is known before the work starts, and works for
  every caller of the library.
- Its state goes from `queued` to `running`, and ends as `done`, `failed`, `cancelled` or
  `interrupted`.
- `get_job` waits for the end and answers with what the first call would have: the result with its
  pictures, or the error.
- Results, errors and pictures are kept for a day after the end, also when the engine restarts.
- A job doesn't belong to its caller's process. Only `cancel_job`, `catkit stop --force` or the
  engine's end stops it.
- A cancelled or interrupted job may have saved a version before that. The error has it in
  `details.saved`.

One call waits at most 45 seconds. A model script gets 180 seconds, or `timeoutSeconds` up to 600;
the wait for its turn doesn't count.

## The same request twice

A `requestId` in the input, any text of the caller's, makes a call that changes something happen
once. For a day, the same ID with the same input from the same owner gives the first call's answer,
or its running job, with `repeat: true`.

- Two inputs are the same if their JSON is, whatever the order of fields. `waitSeconds` and
  `timeoutSeconds` don't count.
- The same ID with another input is a `conflict`.
- A call that failed and saved nothing is run again.
- Another owner's equal request counts too, as a client that reconnects gets a new name. Not for
  operations with `perOwner`.
- Reads ignore it.

## Pictures and other files

An engine's own pictures are in the library, in the job's folder, and go with the job after a day.
What a pack keeps, such as captures, stays.

## Life of the engine

It starts with the first call that needs it and ends after 30 minutes without work or calls; its
browser ends after 5. It ends sooner with `catkit stop`. Ending it loses nothing but running jobs.

### Without a shared engine

`--standalone` runs the engine inside the command, for places that allow no local connection. It is
`busy` while the library has an engine, and `--no-wait` and `--wait` are `bad_input` for anything
but a read. Results are the same.

### Versions

Callers and the engine each have a version and a protocol number, now 1. The same number means that
they can work together, even if one has an operation or field that the other refuses as unknown.
[What a caller does](mcp.md#when-something-is-wrong-with-the-engine) when they differ is the same
for the command.

---

## Between CatKit's own parts

Nothing outside CatKit should use what follows. It is here so that two versions of CatKit can share
a library. What [`src/engine/protocol.ts`](../../src/engine/protocol.ts) calls the protocol covers
this part. Three things in it have to stay readable across protocols: the fields of `engine.json`,
`GET /health` and `POST /stop`.

### Finding the engine

Files in the library folder:

| File           | What it is                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| `engine.lock`  | An SQLite file. The engine holds an exclusive transaction on it as long as it lives, so the system frees it however the engine ends |
| `engine.json`  | `{port,pid,token,protocol,version,built,startedAt}`, written once it listens and removed at the end. Only its owner can read it |
| `engine.log`   | What the engine printed. Started anew when it is over 5 MB                                             |

`token` is 64 hex digits, new at each start. `built` is when the engine's program file was written,
in milliseconds.

A caller:

1. reads `engine.json` and asks `/health`, for at most 2 seconds
2. if that answers with a higher protocol, gives up with `engine_unreachable`
3. if that engine is older, by version or, for the same version, by `built`, asks it to stop if
   idle. A busy one is used, or, with a lower protocol, is `busy`
4. if nothing answers, starts `catkit daemon --library FOLDER` as a process of its own. Of two that
   start at once, the one without the lock ends with 0, and both callers use the other
5. looks again every 25 milliseconds, for a minute. An engine that has the library and can't be
   reached for 3 seconds is `engine_unreachable`

### HTTP

It listens on 127.0.0.1 only. Every request has `Authorization: Bearer TOKEN` and a `Host` of
`127.0.0.1:PORT` or `localhost:PORT`, and no `Origin`; otherwise it is 403. Bodies are JSON, up to
16 MB.

| Request          | Answer                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------ |
| `GET /health`    | `{protocol,version,built,pid,library,jobs,blender}`. `blender` is always `{"state":"idle","workers":0}`: older callers read it |
| `GET /events`    | Server-sent events for the app: a job's record as it changes, and packs that changed        |
| `POST /stop`     | Takes `{ifIdle}` and answers `{stopping}`                                                   |
| `POST /api/NAME` | Runs an operation                                                                           |

A call's body is `{input,owner,cwd,waitSeconds?,askedAt?,resent?}`. `askedAt` is when the caller
itself was asked, so that starting the engine is part of the wait. The answer is 200 with one of

```json
{"ok":true,"result":{"data":{},"passed":false,"images":[{"path":"…","mimeType":"image/png"}],"warning":"…"},"jobId":"job-…"}
{"ok":true,"running":{"jobId":"job-…","state":"queued","ahead":2,"elapsed":0,"progress":"…"}}
{"ok":false,"error":{"code":"…","message":"…"},"jobId":"job-…"}
```

each with `repeat` when it is one. 404 is an unknown path, and 503 an engine that is stopping. Texts
name tools; the command translates them.

For anything but a read, the caller adds a random `requestId` if there is none. When the connection
breaks before a whole answer, it finds the engine again and sends the same call with `resent: true`,
up to four times in all. The engine then answers with what became of the first one, also if that
failed, and without `repeat`.

### Records

In the library: `jobs/ID.json` and the folder `jobs/ID/` with its files, `claims.json`, `reviews/`,
`effect-reviews/` and `deleted-packs/`. Packs are in [docs/format](../format/). Anything here but
packs and `deleted-packs/` can be deleted while no engine runs: that ends claims and open reviews
and forgets jobs.

### The small MCP server

Builds hold a second `catkit mcp`, `catkit-mcp-PLATFORM-ARCH`, that needs less memory. It reads what
to say from `mcp.json` beside it, passes calls to the engine itself, and runs `catkit start --json`
and `catkit mcp --answer PARAMS` for the rest. It has to do what [mcp.md](mcp.md) says, like the
other.
