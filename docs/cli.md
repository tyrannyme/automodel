# The `automodel` command

`automodel` does everything an agent can do with your packs, from a terminal or a script. It comes with
the app and needs nothing else.

```sh
automodel guide              # how to work with Automodel, for you or your agent
automodel --help             # every command; `automodel model build --help` explains one
automodel doctor             # what is there and what is missing
automodel open Market        # the window, on that pack
```

Writing a program that calls it? [What callers can rely on](contract-2/README.md) has every operation,
field, error and exit code.

## From the installed app

| System  | The command                                                                                        |
| ------- | -------------------------------------------------------------------------------------------------- |
| Windows | `automodel` in a new terminal, once the setup has run                                              |
| Linux   | `automodel` in `~/.local/bin`, once you have opened the AppImage. Or `./Automodel-x86_64.AppImage doctor` |
| Mac     | `/Applications/Automodel.app/Contents/MacOS/out/automodel`                                         |

On a Mac, a link gives it the short name. The folder has to be on your PATH:

```sh
mkdir -p ~/.local/bin
ln -s /Applications/Automodel.app/Contents/MacOS/out/automodel ~/.local/bin/automodel
```

## A small pack

A model is a script. This one, `crate.ts`, is an open wooden crate:

```ts
import { box, finish, join } from "flesh";

const board = box(0.58, 0.17, 0.03).round(0.006).color("#a9744a").wood("brushed");
const side = join(...[0, 1, 2].map((row) => board.up(0.1 + row * 0.19)));
const posts = box(0.06, 0.6, 0.06).round(0.008).stand().color("#7a4f2e").corners(0.54, 0.54);
const floor = box(0.5, 0.03, 0.5).color("#7a4f2e").up(0.03);

export default finish({ crate: join(side.front(0.27).around(4), posts, floor) }, 0.4);
```

Build it and look at it:

```sh
export AUTOMODEL_PACK=Market
automodel pack create Market --style "Chunky wood, warm browns."
automodel model plan Crate --brief "A wooden crate, 0.6 m wide"
automodel model build Crate --code @crate.ts --note "First version"
automodel model inspect Crate --view review --to pictures/
automodel model export Crate --to models/ --format fbx
```

A release needs every model reviewed, a license and a scene. `review start` prints the review's ID,
which goes in place of `REVIEW`:

```sh
automodel review start Crate --images pictures/
automodel review submit REVIEW --item Crate --verdict ready
automodel scene arrange --add '[{"model":"Crate"}]'
automodel pack edit --license CC0-1.0
automodel pack check
automodel pack release --to releases/
```

`automodel pack release --wip` makes a draft at any time. `automodel guide flesh` has every word that
a script can use.

In PowerShell, put quotes around `"@crate.ts"`, because a bare `@` means something else there. Put JSON in a file, as
Windows' own PowerShell takes the quotes out of it:

```powershell
$env:AUTOMODEL_PACK = "Market"
automodel pack create Market
automodel model plan Crate --brief "A wooden crate, 0.6 m wide"
automodel model build Crate --code "@crate.ts"
'[{"model":"Crate"}]' > add.json
automodel scene arrange --add "@add.json"
```

## Models you already have

```sh
automodel model import Lamp.glb Bench.fbx --pack Market
automodel model import --samples tree cart lantern rock-large --pack Market
```

The samples are by [Kenney](https://kenney.nl) and free to use (CC0).

## Remarks

What you write and draw in the window waits for whoever works on the pack:

```sh
automodel remark list Market
automodel remark show REMARK                       # with a picture of the marked spot
automodel remark answer REMARK "Rounded the lid."
automodel remark wait Market                       # up to 45 seconds for a new one
```

`remark wait` gives each remark to one agent only. When none came it ends with exit code 7: run it
again to go on waiting.

## Take things out, and put them back

```sh
automodel pack remove --pack Market --models Crate Barrel --references Moodboard
automodel pack put-back --pack Market
```

`pack remove` takes models with their copies in every scene, and also scenes, palettes, references,
documents, skies, captures and more. Their files stay in the pack. `pack put-back` undoes the latest
removal, or the one whose ID you give it.

`automodel pack delete Market --confirm "Market"` saves a full backup in the library first, then
deletes the pack. The answer's `file` is that backup:

```sh
automodel pack restore BACKUP.zip
```

Restoring runs no code. `automodel pack backup Market --to backups/` makes such a
file without deleting anything.

## Input

- **Names.** Packs, models, scenes and the rest go by name, `folder/name`, ID or the start of an ID. A
  name that fits several things fails and lists them.
- **Flags** come from the fields: `triangleBudget` is `--triangle-budget`. A list takes several words,
  as in `--models Crate Barrel` or `--position 3.6 2.9 6.6`.
- **Files.** `@file` is a file's text, for any flag: `--code @crate.ts`. `@-` reads stdin, and `@@` starts a
  value with a real @. Files are UTF-8, or UTF-16 as Windows' own PowerShell writes it.
- **JSON.** `--help` shows the shape of every flag that takes JSON, with an example. `--input FILE` gives
  the whole input as one JSON object, and `--input -` reads it from stdin. Words and flags beside it win.
- **Mistakes.** A misspelt command, flag or field is an error before anything happens. Write
  `--brief=--help` if a value looks like a flag.

| Variable              | Flag        | What it sets                                         |
| --------------------- | ----------- | ---------------------------------------------------- |
| `AUTOMODEL_PACK`      | `--pack`    | The pack                                             |
| `AUTOMODEL_AGENT`     | `--as`      | Who you are, so that what you claim is yours         |
| `AUTOMODEL_LIBRARY`   | `--library` | The library folder                                   |
| `AUTOMODEL_USER_DATA` |             | The folder that holds the default library            |
| `AUTOMODEL_GODOT`     |             | Godot, when it isn't on your PATH as `godot`         |

Without any of these, the library is the app's own: `Automodel/library` in `%APPDATA%` on Windows, in
`~/Library/Application Support` on a Mac, and in `~/.config` on Linux.

## Output

A terminal gets text. A pipe gets one JSON value, and errors are one too:
`{"error":{"code","message","next"}}`. `next` says what to do about it. `--json` and `--text` choose.
`--help` is always text, and so are `guide` and `version` unless you add `--json`.

Pictures are files, listed under `images`. Automodel clears them after a day. `--images FOLDER` copies
them to a folder of yours, and `--to FILE` names the one you asked for. A file that is already there is
never replaced unless you add `--overwrite`.

A long list comes in parts: `total` says how many there are, and `next` is the command for more.

| Exit code | Meaning                                                                          |
| --------- | -------------------------------------------------------------------------------- |
| 0         | Done, or started with `--no-wait`                                                |
| 1         | It failed: the message says why                                                  |
| 2         | Wrong usage                                                                      |
| 3         | Not found, or the name fits more than one                                        |
| 4         | It needs you: a review that only a person decides                                |
| 5         | Something is missing or damaged, or the engine can't be reached                  |
| 6         | Someone else has claimed it, it changed since, or a file is already there        |
| 7         | The time to wait ran out                                                         |
| 8         | It ran and the answer is no: checks, a review or a release check. The work is saved |

A command waits until its work is done. `--wait SECONDS` stops waiting after that long, and `--no-wait`
prints a job ID at once. If a command is cut off, its job goes on:

```sh
automodel job list
automodel job show JOB       # how it stands
automodel job wait JOB       # wait for its result
automodel job cancel JOB
```

## The engine

The first command starts an engine in the background. Every command, MCP client and window on the same
library shares it, and it gives each of them a fair turn. It ends by itself when nobody is
connected and no work is left.

- `automodel status` shows it. `automodel stop` ends it once it has no work, and `automodel stop --force`
  ends it now.
- `automodel engine` runs it in the foreground.
- `--standalone` runs the work inside the command, for sandboxes that allow no background process. It
  can't be used while the library has an engine, or together with `--no-wait`.

## Settings and reviews

`automodel settings` shows the settings, and `automodel settings set NAME VALUE` changes one.

| Setting                             | Values                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `review-by`                         | `agent`: the agent that calls judges (the default). `person`: you do. `off`: only the automatic checks do |
| `name`, `website`, `license`, `about` | What a new pack and its store page say about you                                                        |

An agent with a shell has your permissions. It can change the settings and decide reviews as you.

## An older library

Automodel keeps packs in format 2. To copy a library in the older format 1 by hand:

```sh
automodel library convert OLD-LIBRARY --to NEW-LIBRARY --plan    # how many packs, and the room they need
automodel library convert OLD-LIBRARY --to NEW-LIBRARY
```

`NEW-LIBRARY` has to be empty or not there yet. The old library stays as it is.
