# The `catkit` command, exactly

For using it, read [docs/cli.md](../cli.md). This page is for a program that stands in for it.
`operations.json` has [every operation](README.md#reading-operationsjson) with its command, words
and fields.

## Which command it is

- Words choose the command: the longest `cli.path` that they start with, so `model build-many` is
  never `model build`.
- `catkit tool NAME …` runs the operation with that name or alias, with the same flags and words.
- `catkit help X Y` is `catkit X Y --help`. `--version` and `-v` are `version`. No words, `help`,
  `--help` and `-h` print the overview.
- `catkit NOUN`, or `catkit NOUN --help`, prints that group's commands when only longer commands
  start with it.
- A flag before the command is `bad_input`. So is an unknown command: it names the three nearest, or
  the one meant, if the word is a tool's name.

## From arguments to input

An operation's fields come from words, flags and `--input`. Then the whole input is checked, also
inside JSON.

### Words

- Words that aren't flags or their values fill the fields in `cli.positional`, in order, skipping
  those that a flag has given. If the last of them is a list, it takes all words that are left.
- One word too many is `bad_input`. After `--`, every word is one, whatever it starts with.

### Flags

- A field's flag is its name in kebab case: `triangleBudget` is `--triangle-budget`. For a flag, the
  first of these fields that exists counts: the name itself, with `Id` added, as a plural with `s`,
  as a plural with `Ids`. So `--model` is `modelId`, and `--reference` is `referenceIds`.
- Help and messages show the name without `Id` or `Ids`, unless the operation has a field with the
  short name too.
- `--flag value` and `--flag=value` are the same. A value that is itself a flag of this command must
  use `=`; otherwise it is `bad_input`, and `next` says how to write it.
- A field that is only true or false is a switch: `--world`, `--world=false`, and `--no-world` for
  false.
- A flag given twice counts the last time, except for lists, which grow.
- An unknown flag is `bad_input` and names the three nearest.

### Values

A flag's or a word's text becomes its field's type:

1. `@FILE` is the file's text. `@-` is stdin, read once. `@@` at the start is one real `@`. A file
   that isn't there is `bad_input`. Text is UTF-8, or UTF-16 with a byte order mark. The text is
   kept whole, with a line end at its end.
2. A number field takes a number. If it takes nothing else, other text is `bad_input`.
3. `true` and `false` are values where the field takes them.
4. A field that takes an object or list is parsed as JSON. Broken JSON is `bad_input`.
5. `null` is null, unless the field takes text.
6. Everything else is the text.

A list takes its items in any of these ways, and mixes them: the flag several times; several words
after it; one JSON list (text that starts with `[`); for numbers, one text with commas or spaces.
The words after a list's flag go on until the next word that starts with `--` or is `-h`. For
numbers they go on while they are numbers. One line end at the end of an item is dropped.

### The whole input

`--input` takes a file (with or without `@`), `-` for stdin, or the JSON itself if the text starts
with `{` or `[`. It must be one object. Fields go by their name or by their flag's name; both at
once is `bad_input`.

Flags and words win over it. Words fill the fields that the object leaves out. If it leaves none
out, they replace its fields in order.

### The pack

`--pack` fills `packId`, by name or ID. If a word or `--pack-id` names another pack, it is
`bad_input`. `CATKIT_PACK` counts only when nothing else names one, `--input` included.

A required field that is still missing is `bad_input`, before anything runs: "catkit X needs …",
with the flag of each.

### Fields of the call

Three names in an input belong to the call, not to the operation, and only `--input` can set the
first:

| Field            | Meaning                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `requestId`      | [Done once](engine.md#the-same-request-twice), however often it is sent                       |
| `waitSeconds`    | How long the engine waits for a job, up to 45. The command waits by itself, so use `--wait` |
| `timeoutSeconds` | How long a model script may run: 180 unless given, 600 at most                              |

### Files and folders

A path is the caller's: relative ones start in the folder where the command was started, and `~/` is
the home folder, but not after `@`, where the command reads the file itself. Parents of a file to
write are created. An existing file is a `conflict` unless the operation takes `overwrite` and has
it. `code`, also in each of `models`, takes `@FILE` inside JSON too, where a missing file is
`not_found`.

## Flags that every command takes

| Flag                | Variable         | Meaning                                                              |
| ------------------- | ---------------- | -------------------------------------------------------------------- |
| `--pack PACK`       | `CATKIT_PACK`    | The pack                                                             |
| `--as NAME`         | `CATKIT_AGENT`   | Who calls. `shell` when neither is given                             |
| `--library FOLDER`  | `CATKIT_LIBRARY` | The library                                                          |
| `--input FILE`      |                  | The whole input                                                      |
| `--json`, `--text`  |                  | [What is printed](#what-is-printed)                                  |
| `--images FOLDER`   |                  | Copy the result's pictures there                                     |
| `--wait SECONDS`    |                  | Stop waiting then, with exit code 7                                  |
| `--no-wait`         |                  | Start the job and print its ID                                       |
| `--standalone`      |                  | Run the engine [inside the command](engine.md#without-a-shared-engine) |
| `--help`, `-h`      |                  | Print help and do nothing else                                       |

If an operation has a field with exactly the flag's name, such as a note's `text`, the flag is the
field's.

## Variables

| Variable                                        | Meaning                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| `CATKIT_PACK`, `CATKIT_AGENT`, `CATKIT_LIBRARY` | As above; the flag wins                                               |
| `CATKIT_USER_DATA`                              | The folder with `settings.json` and, in `packs-data`, the default library |
| `APPDATA`, `XDG_CONFIG_HOME`                    | Where that folder is by default: `CatKit` in `APPDATA` on Windows, in `~/Library/Application Support` on macOS, and in `XDG_CONFIG_HOME` or `~/.config` elsewhere |
| `CATKIT_BROWSER`                                | The browser that draws, and no other                                  |
| `CATKIT_GRAPHICS`                               | `gpu` or `software`: how it draws                                     |
| `CATKIT_GODOT`                                  | Godot's program                                                       |
| `CATKIT_POLYHAVEN_DIR`                          | Where Poly Haven downloads are kept                                   |
| `CATKIT_POLYHAVEN_API`                          | Another address for Poly Haven's API. Files may then come from it too |
| `CATKIT_REFERENCE_HOME`                         | Where the reference library is installed                              |
| `CATKIT_FLESH`                                  | A folder with another copy of Flesh                                   |

The first four count as not set when they are empty. Don't set the others to nothing.

All but the first three are read by the engine too, which takes them from the command that started
it. Other `CATKIT_` variables are CatKit's own and may go. A checkout's command uses `.catkit-data`
in the checkout when `CATKIT_USER_DATA` isn't set.

## What is printed

- **stdout** has the answer and nothing else. `--json` or a pipe: one JSON value on one line, with a
  line end. A terminal or `--text`: the same as text.
- **stderr** has a job's ID and progress. In text form it also has the errors.
- `guide` and `version` are text unless `--json` is given. Help is always text.

Text form isn't for programs: names and values with indentation, `none` for nothing.

An error in JSON form goes to stdout too, in place of the answer:

```json
{"error":{"code":"not_found","message":"No model \"Crat\". Nearest: Crate.","next":"Use one of the candidates' names or IDs.","details":{"candidates":[{"id":"…","name":"Crate"}]}}}
```

`message` and `code` are always there, `next` and `details` when they help. Beside `error` there can
be `jobId`, of the job that failed, and `repeat`. If the command line itself is wrong, `--json` or
`--text` anywhere in it chooses the form.

CatKit's own texts name commands here and tools over MCP: "`catkit model build`" for `create_model`.
That goes for errors, and for fields that explain, such as `next`, `answer`, `call` and `fix`. The
names of operations in a job's `operation` are commands as well. What people wrote, paths and code
are never translated.

### Pictures

Pictures are files, listed in `images` by their full path, in the order the operation says.
`--images FOLDER` creates the folder, copies them there and lists the copies: `crate.png`,
`crate-2.png` and so on, after the first word that the command was given, or the command itself. It
never replaces a file, and takes the next free number.

## Exit codes

| Exit code | When                                                                                 |
| --------- | ------------------------------------------------------------------------------------ |
| 0         | Done. Also `--no-wait`, and `job show` of a job that still runs                      |
| 1         | `failed`, `script_timeout`, `cancelled`, `interrupted`, or the output couldn't be written |
| 2         | `bad_input`                                                                          |
| 3         | `not_found`, `ambiguous`                                                             |
| 4         | `needs_person`                                                                       |
| 5         | `renderer_unavailable`, `missing`, `damaged`, `engine_unreachable`. Also `doctor` when a check fails |
| 6         | `claimed`, `conflict`, `busy`                                                        |
| 7         | `--wait` ran out                                                                     |
| 8         | `checks_failed`. Also an answer that is no, as each operation's `notPassed` says: the work is saved and the result printed |

A reader that closes stdout early, such as `head`, is no error.

## Errors

| Code                   | Meaning                                                                | In `details`                           |
| ---------------------- | ---------------------------------------------------------------------- | -------------------------------------- |
| `failed`               | It went wrong in a way that has no code of its own. Many wrong inputs that only the work itself notices are this too | |
| `bad_input`            | The input isn't what the operation takes                               |                                        |
| `not_found`            | No item, file, job or topic by that name                               | `candidates`: up to five `{id,name}`, nearest first |
| `ambiguous`            | The name fits several                                                  | `candidates`                           |
| `needs_person`         | A person decides this review                                           |                                        |
| `renderer_unavailable` | No browser that can draw                                               |                                        |
| `missing`              | Something that must be installed, or a file of the library, isn't there. Also a library from a newer CatKit | |
| `damaged`              | A file of the library can't be read                                    |                                        |
| `engine_unreachable`   | The engine didn't start, or doesn't answer                             |                                        |
| `claimed`              | Another caller has claimed it                                          | `owner`, `note`, `expiresAt`, `kind`, `id` |
| `conflict`             | It changed since the caller read it, a file is there already, or a `requestId` was used for something else | |
| `busy`                 | Something that has to end first                                        |                                        |
| `checks_failed`        | A release that something blocks                                        |                                        |
| `script_timeout`       | A model script ran out of time                                         |                                        |
| `cancelled`            | The job was cancelled                                                  |                                        |
| `interrupted`          | The engine stopped during the job                                      |                                        |

A job that failed after it saved something has `saved` in `details`: a list of the versions. Look at
those before you try again.

## Waiting

A command waits until its work is done. For a [job](engine.md#jobs):

1. The engine is asked to start it and answers at once.
2. If it isn't done by then, stderr gets `job-… started. If this command is cut off, the job goes
   on: catkit job wait job-…`.
3. stderr gets the progress each time it changes, such as `2 of 7: Daymark`, or `3 ahead in line`.
4. stdout gets what the job answers.

With `--no-wait`, or when `--wait` runs out, stdout gets where the job stands:

```json
{"jobId":"job-3f2a9c01b7de","state":"running","elapsed":4,"progress":"2 of 7: Daymark","next":"catkit job wait job-3f2a9c01b7de"}
```

`state` is `queued` or `running`, `ahead` is there while others go first, and `elapsed` is whole
seconds. `job wait ID` waits and answers what the job's command would have, with the same exit code.
`job show ID` answers at once. Ending the command leaves the job running; `job cancel ID` stops it.

`remark wait` waits for a remark. When `--wait` runs out first it prints `{"remarks":[]}` and ends
with 7.

## Help

`--help` prints text and ends with 0, whatever else was given. For an operation, it holds the
description, how to call it, its words, each flag with its shape, limits and default, and an example
for JSON. Its layout isn't promised, but that every flag is in it is.

## Commands that aren't operations

They answer without the engine, except as noted. `commands` in `operations.json` has their words and
flags.

| Command            | JSON answer                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| `tools [WORDS]`    | `{"commands":[{"command","summary"}],"guide"?:[{"command","about"}]}`: the ten best commands and up to four guide topics; without words, every command |
| `guide [TOPIC] [FILE]` | The topic's text; without one, the start page and a list of topics. The texts are the files in `guide/`. An unknown topic is `not_found` |
| `doctor`           | `{"ok","checks":[{"name","ok","detail","next"?}]}` for CatKit, Node, Library, Settings, Engine, Browser and Godot. Ends with 5 unless all are ok. Doing without Godot is ok |
| `open [PACK]`      | `{"opened"}`: the pack's name, or `CatKit` without one. Starts the installed app or brings it up. `missing` if there is none                |
| `setup CLIENT`     | The entry for an MCP client, below                                                                |
| `mcp`              | Serves [MCP](mcp.md) on stdin and stdout until stdin ends                                         |
| `start`            | Starts the engine if none runs, and answers like `status`                                         |
| `status`           | `{"running":true,"library","version","pid","jobs":{"today","latest"}}` with up to five jobs, or `{"running":false,"library"}` |
| `stop [--force]`   | `{"stopped":true}`, or `{"stopped":false,"note"}` when none ran. With work to do it is `busy`, unless forced: then the jobs are `interrupted` |
| `daemon`           | Runs the engine here until it is stopped. `--idle-minutes` is when it ends by itself              |
| `version`          | The version on one line; with `--json`, `{"version","root"}`                                      |

`setup claude` answers `{"run","file","add","note"?}`: the client's own command, the file, and the
entry to put in it. `setup codex` has `file` and `add`, which is TOML, and refuses `--write`. `setup
cursor` and other names have `add`, and `file` where it is known. `--write` adds the entry to the
file in the current folder, keeps what else is in it, and answers `{"wrote","next","note"?}`. A file
that isn't valid JSON is left alone: `conflict`.
