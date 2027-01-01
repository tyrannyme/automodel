# The MCP server, exactly

For connecting a client, run `automodel setup`. This page is for a program that talks to `automodel mcp`, or stands in for it. What the operations do, take and answer is in
[operations.json](README.md#reading-operationsjson), and is the same as in a shell.

## Start and end

`automodel mcp` speaks MCP over stdio: one JSON-RPC message on each line of stdin and stdout, and
nothing else on stdout. It takes `--library`, `--as`, `--standalone` and `--all-tools`. It ends with
0 when stdin ends. Jobs go on without it.

`initialize` answers

- `serverInfo`: `{"name":"automodel","version"}`
- `capabilities`: `{"tools":{}}`. There are no resources, prompts or notices that the list changed.
- `instructions`: the text in `mcp.instructions` of `operations.json`
- `protocolVersion`: the client's, if it is one of `mcp.protocols`; otherwise the first of those

It answers `ping`, `tools/list` and `tools/call`. Any other request is JSON-RPC error -32601. The
handshake and the list need no engine: that starts with the first call that does.

The caller's name, for [claims and turns](engine.md#who-calls), is `--as` or `AUTOMODEL_AGENT`. Without
either it is the client's name and four random hex digits, such as `cursor-3fa9`, new at each start.
Relative paths start in the folder where the server was started.

## The list

`tools/list` gives the tools that `mcp.listed` names, in that order, on one page:

- **The listed operations.** `name`, `description`, `inputSchema` (the operation's `input`) and
  `annotations`, without `readOnlyHint` when it is false.
- **Those with `listedFields`** show only these fields in full. Each other field is there with no
  more than its `type`, and the description ends with: ``Fields with no more than a type here have
  their shape in find_tools { query: "NAME.FIELD" }, or all of them in { query: "NAME" }.`` FIELD is
  the first field that isn't shown.
- **`guide`, `find_tools` and `call_tool`**, as `mcp.own` has them.

With `--all-tools` it is `guide`, every operation that isn't a person's, in the order of
`operations`, and `doctor`. All are whole, and `find_tools` and `call_tool` aren't in it.

Whatever the list shows, `tools/call` takes any operation by its name. A person's
operations (`person` in `operations.json`) don't exist here.

## Finding and calling the others

**`find_tools`** takes `query`. If all of its words, split at spaces and commas, are names of tools,
or a tool and a field such as `scene_arrange.lights`, it describes them:

- a tool: `{"name","description","input","annotations"?}`, with `input` as a JSON Schema. `annotations` are there if it can
  overwrite or reaches the internet.
- a field: `{"name":"TOOL.FIELD","description"?,"input"}`, with that field's schema as text
- several: `{"tools":[…]}`

Otherwise it searches: `{"tools":[{"name","summary"}],"guide"?:[{"topic","about"}],"next"}`, with at
most ten tools and four topics, best first. A word in a tool's name, command or summary counts three
times one in its description.

**`call_tool`** takes `name` and `input`, and answers what a direct call would. `input` may be an
object or its JSON as text, which some clients send.

**`guide`** answers the same texts as `automodel guide`, [with tools](README.md#the-guide) where a shell has commands.

## Answers

The first content part is text: the result as one JSON value, or the text itself for `guide`. The
fields that [any result may have](README.md#fields-that-any-result-may-have) are in it, `images` as
full paths.

Then come the pictures as image parts, in the order of `images`, up to 6 MiB of files in one answer.
One that doesn't fit is left out, later ones that do are still sent, and [`imageWarnings`](README.md#pictures) says which
to open as files.

A result over 100,000 characters isn't sent, here or in a shell. The call has done its work, but its
answer is the error `failed`, which says how to ask for less.

An answer that is no, such as a failed check, isn't an error here: read `checks`, `ready` or
`settled`. In a shell it is exit code 8.

## Errors

A call that fails is a normal response with `isError: true`. Its text is

```json
{"error":{"code":"not_found","message":"…","next":"…","details":{}},"job":"job-…","repeat":true}
```

with the [codes](command.md#errors) of the command. `next`, `details`, `job` and `repeat` are
there when they apply. Texts name tools, with their input in braces: `job_wait { job: "job-…" }`.

- An unknown tool, or a person's, is `bad_input` and names the nearest ones.
- Broken messages and a `tools/call` without a name are the protocol's own errors. Rely on their
  being errors, not on which.

## Waiting and cancelling

A call waits up to 45 seconds, or `waitSeconds` in its input if that is less. The time to start the
engine counts. Work that isn't done by then goes on, and the call answers, without `isError`:

```json
{"job":"job-3f2a9c01b7de","state":"running","elapsed":45,"progress":"2 of 7: Daymark","next":"job_wait { job: \"job-3f2a9c01b7de\" }"}
```

`job_wait` waits again and answers what the call would have. `job_show` answers at once.

After `notifications/cancelled` the call gets no answer, but its job goes on. `job_cancel` stops it.
Calls run side by side, and answers come in the order they are ready.

## When something is wrong with the engine

The client only sees tool results; the server stays up in every case.

| The engine                       | What the call does                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------- |
| isn't running                    | Starts it and goes on. It is the same engine that commands and the app use                |
| can't start                      | `engine_unreachable`, or the reason's own code. The next call tries again                 |
| ended or restarted between calls | Finds or starts the new one and goes on                                                   |
| ended during the call            | Asks again, up to four times in all, as [the same request](engine.md#the-same-request-twice), so nothing is done twice. Then `engine_unreachable` |
| had a job running when it ended  | `interrupted`; `details.saved` has what the job saved                                     |
| is older, or an older build      | Waits for its work, says so in `progress`, and [starts the new one](README.md#the-engine)    |
| is newer                         | Uses it if the two fit together, otherwise `engine_unreachable`: update this one           |
| has other work to do             | The job is `queued`, with `ahead`                                                         |

If Automodel was moved or updated after the client started the server, a failed call has a second text
part that says to restart the client.
