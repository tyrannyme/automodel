# The engine and what its callers share

One engine serves a library. The command, MCP servers and the app are its clients, so what one does,
all see.

How callers reach the engine isn't promised: files, addresses and messages between Automodel's own parts change with it.

## Names and IDs

IDs are UUIDs. Where an operation names a pack, model, scene, palette, reference or
document, it takes any of these, and the first that fits counts:

1. the whole ID
2. the name, whatever its capitals. Letters that Unicode can write in two ways are the same
3. for a model, its folder and name: `props/Barrel`. The end of a longer folder path is enough:
   `wood/Barrel` for `props/wood`
4. the start of the ID, from four characters on

Two or more that fit in the same step are `ambiguous`. None is `not_found`. A name that is only
close is suggested in `candidates`, never used. Spaces around a name count.

This goes for every field that names one of these, also inside lists and objects. Items belong to the pack in `pack`, or to the one
that the operation copies from. [Names](README.md#names) has what else goes by name, such as shots, skies and a scene's objects, and the numbers of
versions. Jobs, reviews and remarks go by their ID alone.

A pack whose file can't be read is still there: its ID gives `damaged`, `pack list` has it under
`damaged`, and a name that isn't found says that it may be the unreadable one.

## Who calls

Every call has an owner: `--as`, `AUTOMODEL_AGENT`, `shell`, or an MCP client's [own
name](mcp.md#start-and-end). Turns, claims, repeated requests and the list of jobs go by it. It is a
name, not a permission. `person`, in any capitals, is `bad_input`: that is the person, as is [`The person`](README.md#the-engine).

**Turns.** Model scripts share a few places, the renderer draws one thing at a time, and one model
is written by one job at a time. Whoever waits for one of these is served in turns by owner, so
fifty builds of one don't hold up the single build of another.

**Claims.** `claim take` marks a pack, models, scenes or modules as an owner's. Until it ends, another
owner's writes to them are `claimed`, with the owner and note in `details`. A write touches the
models, scenes and modules that its input names. Reads, exports and new items touch none. While the
whole pack is claimed, every other owner's write to it is refused, and nobody can claim the whole
pack while another owner has a claim in it. A claim ends 30 minutes after its owner last wrote to
the item, or with `claim release`. `shell` can't claim, as any shell has that name.

## Jobs

Operations of the kinds `model`, `render`, `review` and `build` run as jobs. Others do too when the
call has a `requestId` and changes something.

- A job's ID is `job-` and twelve hex digits. It is known before the work starts, and works for
  every caller of the library.
- Its state goes from `queued` to `running`, and ends as `done`, `failed`, `cancelled` or
  `interrupted`.
- `job wait` waits for the end and answers with what the first call would have: the result with its
  pictures, or the error.
- Results, errors and pictures are kept for a day after the end, also when the engine restarts.
- A job doesn't belong to its caller's process. Only `job cancel`, `automodel stop --force` or the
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

It starts with the first call that needs it and ends when nobody is connected and no work is left.
[The engine](README.md#the-engine) has the details. Ending it sooner, with `automodel stop`, loses nothing but running jobs.

### Without a shared engine

`--standalone` runs the engine inside the command, for places that allow no local connection. It is
`busy` while the library has an engine, and `--no-wait` and `--wait` are `bad_input` for anything
but a read. Results are the same.
