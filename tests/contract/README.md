# Cases that hold a program to the contract

`docs/contract` says what callers of CatKit can rely on. These cases check it on any program:

```sh
node tests/contract/run.ts                          # this checkout's command
node tests/contract/run.ts --command ./catkit       # another one
node tests/contract/run.ts --only "^jobs|claims"    # cases whose name matches
node tests/contract/run.ts --only remarks --show    # what every step answered
```

The program is run as `PROGRAM ARGUMENTS`; one that ends in `.js`, `.mjs` or `.ts` is run with Node.
`--jobs N` sets how many cases run side by side, and `--keep` leaves their folders. They run in
`pnpm test` too, from `tests/contract.test.ts`.

Each case gets a new folder to work in, a library of its own and no `CATKIT_` variables but those
below, so it can't touch your packs. At its end the engine it started is stopped. Poly Haven is a
small server in the runner. Cases with `"needs": ["browser"]` are left out when `doctor` finds none,
and a checkout needs `pnpm build:page` for them.

## Checked at every step

- stdout is one JSON value on one line.
- The result fits the operation's `result` in `operations.json`, with no unknown field.
- An error has a known code, the exit code for it, and nothing beside it but `jobId` and `repeat`.
- `images` are full paths of pictures, and over MCP the image parts are these files.
- The exit code is 0, unless the step says otherwise.

## Writing a case

A file in `cases/` is a list of `{"name", "needs"?, "env"?, "steps"}`. A case ends at the first step
that goes wrong.

| Step              | What it does                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run`             | Runs the command with these arguments. `stdin`, `env` and `cwd` go with it                                                                                    |
| `mcp`             | Uses the MCP session with this name, and starts it at first, with `args`, `env` and `client` as the client's name. `initialize` is what the handshake answers |
| … `call`          | Calls a tool with `input`; through `call_tool` with `found: true`                                                                                             |
| … `method`        | Sends a request with `params`; `out` is the whole response                                                                                                    |
| … `close`         | Ends stdin and waits for a clean end                                                                                                                          |
| `write`           | Writes files first: a text, `{"copy": "fixtures/…"}`, `{"json": …}`, `{"merge": …}` into the JSON that is there, or `null` to delete                          |
| `together`        | Runs a list of steps at once                                                                                                                                  |
| `start`, `finish` | Lets a step go on under a name, and waits for it                                                                                                              |

| Expected   | What it holds                                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `out`      | The answer                                                                                                                                                                          |
| `error`    | The error's code; with `says`, `next` and `details` for its message and the rest                                                                                                    |
| `exit`     | The exit code                                                                                                                                                                       |
| `text`     | All of stdout, or an MCP answer's first part, as text instead of JSON                                                                                                               |
| `err`      | stderr                                                                                                                                                                              |
| `pictures` | How many pictures, or a list with each one's `type`, `width` and `height`                                                                                                           |
| `files`    | Files afterwards: their `type`, `bytes`, `width`, `height`, `text`, `json` or, in a ZIP, `holds`; or `null` for none                                                                |
| `save`     | Names for values of the answer, by path: `{"crate": "models.0.id"}`. Then `${crate}` stands for it in later steps, as `${folder}`, `${library}` and `${userData}` do from the start |

An object matches if the fields that are written down do. Lists match item by item. Instead of a
value there can be:

| Pattern                                         | Matches                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| `"<id>"`, `"<job>"`, `"<time>"`, `"<path>"`     | An ID, a job's ID, a time, a full path                             |
| `"<text>"`, `"<number>"`, `"<any>"`, `"<none>"` | Any text with something in it, any number, anything, no such field |
| `"re:…"`                                        | A text that this pattern finds                                     |
| `"path:…"`                                      | The path of this file in the case's folder                         |
| `{"$about": 0.5, "$within": 0.001}`             | A number near it                                                   |
| `{"$count": 3}`                                 | A list this long                                                   |
| `{"$has": […]}`                                 | A list with items like these, in any order                         |
