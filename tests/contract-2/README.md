# Cases that hold a program to the contract

[`docs/contract-2`](../../docs/contract-2/README.md) says what callers of Automodel can rely on. These cases check it on
any program:

```sh
node tests/contract-2/run.ts --command out/automodel                    # every case
node tests/contract-2/run.ts --command out/automodel --only "^0[1-4]"   # the files 01 to 04
node tests/contract-2/run.ts --command out/automodel --only remarks --show   # what every step answered
node tests/contract-2/run.ts --command out/automodel --summary          # how far each case came
```

The program is run as `PROGRAM ARGUMENTS`; one that ends in `.js`, `.mjs` or `.ts` is run with Node.
`--jobs N` sets how many cases run side by side, and `--keep` leaves their folders. The runner and the files that the
cases use are in `tests/contract`.

Each case gets a new folder to work in, an empty library of its own (`library` in `AUTOMODEL_USER_DATA`) and no other
`AUTOMODEL_` variables but those it sets, so it can't touch your packs. Poly Haven is a small server in the runner.

`tests/contract-2.cases.test.ts` checks the cases by reading: that each command, flag, field and answer is one of
`docs/contract-2`, and that each command has a case.

## For a program that isn't finished

The files are numbered, and the cases run in that order: first what a program says about itself, then
reading, then changing, then building, and drawing near the end. Many cases start from the
[example library](../../fixtures/format-2), so reading can be tried before anything can be made.

`--summary` prints one line for each case, such as `06-models: planned and edited: 3 of 12, then
model edit`: three steps went right, and the fourth, a `model edit`, didn't. At the end it counts which
commands the cases stopped at: the first of those holds up the most cases.

## Checked at every step

- stdout is one JSON value on one line.
- The result fits the operation's `result` in `operations.json`, with no unknown field.
- An error has a known code, the exit code for it, and nothing beside it but `job` and `repeat`.
- `images` are full paths of pictures, and over MCP the image parts are these files.
- The exit code is 0, unless the step says otherwise.
- **No answer has a `null`**, and an `error` in one of `items` has a known code and a message.
- **Nothing is left running.** At the end of a case, every process that it started must be gone within
  5 seconds after the last caller, unless a job was left that no step saw the end of. A process counts
  if it has the case's variables or a file open in its folder. Only Linux can be asked for that; on
  other systems the check is left out.

## Writing a case

A file in `cases/` is a list of `{"name", "needs"?, "env"?, "steps"}`. A case ends at the first step
that goes wrong.

`needs` can be `renderer`, a program that can draw; `no renderer`; `godot`; or `linux`. The first three
go by the checks in `doctor` called `Renderer` and `Godot`.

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

| Expected   | What it holds                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `out`      | The answer                                                                                                                                                                              |
| `error`    | The error's code; with `says`, `next` and `details` for its message and the rest                                                                                                        |
| `exit`     | The exit code                                                                                                                                                                           |
| `text`     | All of stdout, or an MCP answer's first part, as text instead of JSON                                                                                                                   |
| `err`      | stderr                                                                                                                                                                                  |
| `pictures` | How many pictures, or a list with each one's `type`, `width` and `height`                                                                                                               |
| `files`    | Files afterwards: their `type`, `bytes`, `width`, `height`, `text`, `json` or, in a ZIP, `holds`, some of its names, and `inside`, the same for files in it by name; or `null` for none |
| `save`     | Names for values of the answer, by path: `{"crate": "models.0.id"}`. Then `${crate}` stands for it in later steps, as `${folder}`, `${library}` and `${userData}` do from the start     |

A step can also have these:

| Field     | What it does                                                                                                                                                                                                                  |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run`     | Can also be one text that an answer gave, such as its `next`: `"${next}"`                                                                                                                                                     |
| `example` | Runs the example that `operations.json` has for this command, with its words in capitals taken from `with`: `{"example": "job wait", "with": {"JOB": "${job}"}}`                                                              |
| `help`    | Asks every command for its help, and looks for its example and for each field's flag, values, default and whether it is required                                                                                              |
| `gone`    | Waits up to this many seconds until no process of the case is left. Linux only                                                                                                                                                |
| `kill`    | Kills the process with this number, if it is one of the case's. Linux only                                                                                                                                                    |
| `exit`    | Can be a list of codes, where the contract allows more than one                                                                                                                                                               |
| `write`   | `{"copy": …}` takes folders too. `{"set": {"models.0.name": …}}` changes single fields of a JSON file that is there. `{"times": 100, "json": …}` writes a list with 100 of these, with the number of each for `$n`            |
| `files`   | For a folder: `{"names": […]}` is all that is in it, and `{"like": "fixtures/…"}` means the same files as in that one, and for a file, the same as that file. JSON is compared by what it says, and a WebP only has to be one |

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

`files/every-field-1.zip` is a backup in the older [format 1](../../docs/format-2/conversion.md), of the first pack in
`fixtures/format`.
