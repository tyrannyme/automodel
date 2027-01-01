# What callers can rely on

Scripts and agents use Automodel through two doors: the `automodel` command and the MCP server that
`automodel mcp` starts. These pages say what both promise, exactly enough to write a program that
calls them or takes their place. [The command](../cli.md) is the short page for using it.

| File | What it holds |
| --- | --- |
| This page | What is promised, and the rules that all operations share |
| [operations.md](operations.md) | Every operation with its input and answer |
| [operations.json](operations.json) | The same [for programs](#reading-operationsjson), with every description, range and limit |
| [command.md](command.md) | How arguments become input, what is printed, exit codes, errors, variables |
| [mcp.md](mcp.md) | The handshake, the tools a client sees, how results and errors look |
| [engine.md](engine.md) | Names, jobs, claims and repeated requests |
| [scripts.md](scripts.md) | What a model script may use, its limits and its errors |
| [checks.md](checks.md) | The automatic checks, and what fails a model |
| [releases.md](releases.md) | What a release holds |
| [window.md](window.md) | What the window asks of the engine. Not promised to others |
| [The cases](../../tests/contract-2/README.md) | Runs that hold any program to all of this |

What a pack is on disk is in [library format 2](../format-2/library.md).

## What is promised

- **Names and shapes.** Operations, commands, flags, fields, results, error codes and
  exit codes stay. A result may gain a field, so ignore one you don't know. An input never does
  that: an unknown field is refused.
- **Texts.** Read `code`, `details` and the exit code; `message` and `next` are for whoever reads
  them, and their wording may change. They do promise this: `message` names what is wrong, and a
  command or tool that `next` names exists and can be run as it is written, once its CAPITALS are
  filled in.
- **Descriptions** in `operations.json` are what agents read to choose a tool, so a replacement
  needs them word for word. They change when agents misread them.
- **Pictures** promise their kind, their size and what they show, not their pixels. **Measured
  numbers** are metres or whole counts, right to a millimetre.
- **Order.** Lists keep the order that their operation's description gives. JSON's fields have none.

## Names

- **A tool is called what its command is**, with `_` between the words and for `-`: `model build` is `model_build`, `pack put-back` is `pack_put_back`.
- **A field is called what it holds**: `pack`, `model`, `models`, `scene`, `version`, `job`, not `packId`. All of these take [a name or an ID](engine.md#names-and-ids). After the names, a reference picture or a sky also goes by its name with the ending of its type: `iron-bands.png` finds the PNG `iron-bands`. For a JPEG that is `.jpg` or `.jpeg`.
- **A scene whose name starts with its pack's** also goes by the rest, which is how the window shows it: in the pack `Market`, `Overview` finds `Market — Overview`. Between the two are spaces, one `—`, `–` or `-`, and spaces, and capitals don't matter. This comes where a model's `folder/name` does: after whole IDs and names, before the start of an ID. So a scene called `Overview` is found first, and two that fit are `ambiguous`. The nearest names in `candidates` go by the short one too. Answers always have the whole name, and `scene create Overview` makes a scene of exactly that name.
- **What is added without a name** gets its file's. A model's, a picture's and a sky's leaves the ending out, `iron-bands`; a document's keeps it, `rules.md`. If the pack has a picture of that name already, in any capitals, the new one is `iron-bands.png`, then `iron-bands (2)`, `iron-bands (3)`.
- A flag is its field in kebab case, or the singular of a field that takes a list: `--model` is `models` where there is no `model`. Nothing else is tried.
- **`null` after a flag takes the setting away** wherever `limits` has `null` for the field, also where the field is a name or a text: `pack edit --release-scene null --license null`. The word itself, should anybody need it, goes in `--input`.
- **`true` or `false` right after a switch is its value**: `--save false` is `--save=false` and `--no-save`. Help shows a switch that is on by default as `--no-save`.
- **`--text` alone is the kind of output, `--text WORDS` is the field `text`.** Every command takes `--text` for indented text instead of JSON. `pack note` and `remark answer` have a field `text` too. There, a `--text` that is last or
  stands before another `--` flag is about the output, and with a word after it, or `=`, it is the field: `remark answer ID "Done." --text`, `remark answer ID --text "Done."`, `--text="--bold is gone"`. Only the first kind makes an error text as well.
  When the field is missing and there is a bare `--text`, `next` says to write `--text=WORDS`.
- A version of a model goes by its number too, counted from 1: `--version 3`. Shots, captures, skies, notes, modules, effect sets and a scene's objects and groups go by name or ID, where their names are unique.

**In answers**, a thing has its `id` and `name` under those names. Where an answer names another thing, it does so as `{"id":"…","name":"…"}`. A version is `{"id":"…","number":3}`.
Fields that a pack has saved too are called what [the format](../format-2/pack.md) calls them, and have its units: metres, degrees, plain factors, colours with `#`.
A field that has nothing to say isn't there. No answer has `null`.

## One or many

An operation that works on things of a kind takes a list, and answers a list. There is no second operation for many, or for one.

- Fields that all of them share stand beside the list, and fields of each stand in it.
- **In a shell**, where the list holds objects, the fields of its first item also work as words and flags: `automodel model build Crate --code @crate.ts --note "First"` is
  `{"models":[{"model":"Crate","code":"…","note":"First"}]}`. With the list itself given too, by its flag or `--input`, such a flag is `bad_input`. `--input` holds the whole input as a tool takes it, so an item's fields are only in its list there. [The operations](operations.md) says which list that is.
- Each item is done or fails by itself, in the order given, and has an `error` with `code`, `message` and `next?` if it failed. The answer has the same order. When there was only one item and it
  failed, the whole call fails with that error instead. An operation marked **all or nothing** changes nothing if one item is wrong.
- Exit code 8 when an item failed and another didn't, or when one doesn't pass [its checks](checks.md), also a single one.

## Lists

`{"total":412,"items":[…],"next":"automodel model list --pack Village --from 200"}`

`total` is how many fit the question. `items` are as many of them as fit in an answer, 200 at most, or fewer where that is said. `next` is there when more follow: the call for them, a tool's over MCP. `from` is the place of the first item, from 0. An operation whose list always fits has neither `from` nor `next`. The one exception is `pack list` in [a library that is still empty](#folders-and-variables).

## Changes

A change answers what it changed, as the operation that lists or shows that kind of thing does, but shorter: no script, history or long text that the caller has just sent.
Removing anything can be undone with `pack put-back`, whoever did it.

## The engine

- It is a process of its own, started by the first call that needs it, and ready at once: nothing is loaded before something asks for it. No window is needed.
- On a busy computer it can take seconds to be ready. The caller waits up to 30 seconds while the engine that it started is alive, and starts no second one meanwhile. When that one has ended and none can be reached, the caller starts another. `engine_unreachable` comes after those 30 seconds, or when engines keep ending.
- It ends when no caller is connected and no job is unfinished, and leaves nothing running. A caller is connected while its process lives: a command until it prints its answer, an MCP server until its stdin ends, the app while it is
  open. So there is no idle time to set, and a command that starts and ends an engine by itself is the usual case.
- `--no-wait` leaves a job, and with it the engine, until the job is done.
- `status` and `stop` that reach an engine just as it ends answer as if none ran, and never `engine_unreachable` for that.
- `engine` runs one in the foreground until it is stopped.
  A word or flag that `engine`, `status` or `stop` doesn't know is `bad_input`, as with any command. After `engine stop` and `engine status`, `next` is `automodel stop` and `automodel status`: an engine that ran instead would never come back.
- [One lock](../format-2/library.md#one-writer) decides who is the engine. How callers reach it is not part of this contract. [What the window asks of it](window.md) isn't either.
- What the person does in the window counts as done by `The person`. No caller can take that name, nor `person`, in any capitals: that is `bad_input`. Claims hold agents back from each other, never the person.
- An engine of an older version, or of an older build of the same one, ends when it can and the caller starts the new one. If it has work, the caller waits for that, and says so on stderr or in `progress`. Work is a job that isn't done. A caller that is only connected isn't: an MCP server or a window from before the update stays up, and its next call finds the new engine. Where the two no longer fit together, that call says to start the client or the window again, and nothing is lost.

## Axes

**Y is up, the front of a model faces +Z, and X is to the right of someone who looks at its front.** Lengths are metres and angles degrees. That goes for scripts, acceptance, measurements, notes of the checks, scenes and cameras alike.

## Folders and variables

`AUTOMODEL_LIBRARY` and `--library` name the library, a folder in format 2. Without them it is `library` in `AUTOMODEL_USER_DATA`, or else in the app's data folder: `Automodel` in `APPDATA` on Windows, in `~/Library/Application Support` on macOS, and in `XDG_CONFIG_HOME` or `~/.config` elsewhere. Settings are in the library, so another library has its own.

There are [other variables](command.md#variables) too.

A library of format 1 is `bad_input`, with `next` naming the command that [converts it](operations.md#commands-that-arent-operations).

**While somebody's packs are still in an older library**, of format 1, an agent that looks for one must not make a second one of its name. So `next` of `pack list`, and of the `not_found` for any pack, then holds a sentence, not a call: that the packs aren't here yet, and that Automodel brings them over when the person opens it. It is there when all of this is so, and gone with the first pack:

- the library is the default one, without `--library` or `AUTOMODEL_LIBRARY`
- it has no pack and no `converted.json`: nothing was brought, and the person didn't choose to leave them
- the default library of format 1 has a pack

## Pictures

**No picture is left out in silence.** Beside `images`, any answer may have `imageWarnings`, in a shell as over MCP:

```json
{"images":["/…/review.png"],"imageWarnings":[{"path":"/…/review.png","reason":"too_large","omitted":true,"next":"review_view { review: \"review-3f2a9c01\", items: [\"Crate\"], view: \"review\" }"}]}
```

| `reason` | When |
| --- | --- |
| `missing` | The file was made or saved, and is gone |
| `unreadable` | The file is there, and isn't a whole picture |
| `too_large` | Over MCP: it doesn't fit in [the 6 MiB of an answer](mcp.md#answers). The caller can open it by its path |
| `one_color` | It shows one colour only: over the whole picture, no channel differs by more than 2 of 255. In a sheet each panel is looked at by itself, and `panels` names those, as they are labelled |

- `omitted` is `true` when the picture isn't among the answer's image parts, and otherwise not there.
- `images` has only files that can be opened. So one that is `missing` or `unreadable` is in `imageWarnings` alone.
- `next` is the call for one view, or one item, that is smaller or drawn anew. Where there is none, it says to open the file.
- `warning` says nothing about pictures.
- Where a picture is all that was asked for, as in `capture show`, a file that is gone is the error `missing`.
- A picture of one colour is only a warning: it may be meant.

## Errors

[command.md](command.md#errors) has the codes and the exit codes. Where more than one could be meant:

| What happened | Code |
| --- | --- |
| The library was saved by a newer version, or its folder has other things in it and isn't a library | `damaged`. The `message` says which |
| `library convert` to a folder that has something in it | `conflict` |
| `library convert` from a folder without packs | `bad_input` |
| What is to be removed is still in use, such as a sky that lights a scene | `bad_input`, naming what uses it |
| Exporting in a format that the model has no file of, such as `vox` | `bad_input` |
| A file of the library that the work needs is gone, such as a model's when its pack is backed up | `missing`, naming the file |
| A file that the caller gave can't be used: a backup that is broken or from a newer version, a picture that isn't one | `failed` |
| Something is named that isn't there | `not_found`. `next` is how to get it, when it can be made: `model plan` for a model that is to be built, `pack create` for a pack |
| The model is there, but has no version yet | `bad_input` for what needs one, such as `model inspect`, with the `model build` that makes it as `next` |
| No scene is named, and the pack has none | `not_found`, but for `scene arrange`, which makes one |

**A `message` is for someone who knows only the command and the guide.** It names the thing, the flag or the value that is wrong as the caller wrote it, and says what would be right. It has no names of the program's own, such as a function, a type or `models[0].edits[0].old` where the caller wrote `--edits`. `next` is a command or a call that works as it stands, but for what only the caller can know.

**A field or flag that the operation doesn't have** is `bad_input` before anything is written, also deep inside an object or in an item of a list, and beside `name` and `input` of `call_tool`. The `message` has it as the caller wrote it and the nearest one that
is right: `--stlye`, `--style`. Several that are wrong are all in one message. One that has nothing near it is named alone.

An unknown command says which one it was: `There is no command "model lisst"`, with the nearest ones. If its first word is a group, they are that group's, and `next` is the group's help. That is so with `--help` after it too. A flag before the command is `bad_input`, and says that flags go after it.

## Scripts and models from elsewhere

`model query` and `model refine` open any model that a pack can hold, also one that was imported.

- A texture may be of any type that a GLB can have, a JPEG too. One that the script doesn't change stays in the new version byte for byte.
- What nothing uses any more after a change doesn't stay in the file: meshes, materials, textures and their data.

## Files it writes

`--to`, and `to` of a tool, is the same everywhere:

- A folder that is there, or a path that ends in a slash, gets the file under its usual name.
- Anything else is the file. Its ending must be one that the operation writes, or else it is `bad_input`, which names those.
- Folders on the way are made. A file that is there is a `conflict`, unless `overwrite` is given.

| What | Its usual name |
| --- | --- |
| A backup | `village-market-backup.zip` |
| A release, a draft | `VillageMarket_v1.0.zip`, `VillageMarket_v1.0-wip.zip` |
| Store pictures, a folder | `VillageMarket_itch` |
| A picture of a model | `market-stall.png`, or with its view, `market-stall-review.png` |
| Its clips, its game camera | `market-stall-clips.png`, `market-stall-game-camera.png` |
| A capture | Its name, or its scene's and shot's: `square-game.png`, `.webm` or `.gif` |
| A texture | Its model's and its own: `market-stall-wood.png` |
| A model | `market-stall.glb`, and for Unreal a file for each clip, `market-stall-open.fbx` |

`model textures` and an export of several models only take a folder, which is made if it isn't there.

## Help

It is written from the same list as the tools, [operations.json](operations.json), so that the two can't differ. `--help` prints it and ends with 0, whatever else was given, words of the command too. It names commands, never tools: `pack restore` and not `pack_restore`.

- **`automodel --help`** has the commands by kind of thing, a line for each group and not for each command, how to start, and the flags that every command takes.
- **`automodel model --help`**, and `automodel model`, has the group's commands, each with its `summary`. So has `library`.
- **`automodel model build --help`** has the usage with the words by place, the `description`, every field with its flag, its kind or the values it can have, its limits, its default, and `required` where it is; then the `rules`, and the `example`. For a flag that takes JSON it shows the shape of that JSON with all its fields, and the value from `examples`, if there is one.
- `mcp`, `guide`, `library convert` and the other commands have the same.

## The guide

`automodel guide [TOPIC] [FILE]`, and the tool `guide`. Without a topic it is one screen, `guide/quick.md`: the shortest way to a model and its picture, from a script and from a file that the person has, and what to read before more than that. It has at most 40 lines of at most 100 characters, and says how to call `guide start` and `guide list`.

| Topic | Its text |
| --- | --- |
| `start` | `guide/start.md`: the whole way of working, its rules and what to read for which job |
| `list` | Every topic, `start` first, each with a line that says what it is for: the `description` of a skill, as far as its first full stop, or else the page's title |
| A page, such as `kits` | `guide/kits.md` |
| A skill, such as `characters` | `guide/skills/characters/SKILL.md`, without its front matter |
| `flesh` | `guide/flesh.md`, and after it Flesh's own `docs/guide.md` |
| `moving` | Flesh's `docs/moving.md` |
| One of Flesh's examples, such as `gardener` | Its script |

`FILE` is a file beside the page or the skill, by its path: `guide character-animation fox.ts`. An unknown topic or file is `not_found`, with the nearest ones as `candidates`.

These texts come with Automodel. Flesh's are those of the version that runs the scripts, and say ``guide { topic: "X" }`` where they have `flesh guide X`. `tools WORDS` and `find_tools` search the pages and the skills too.
Over MCP a page is as it is written, with tools. In a shell it names [commands](command.md#what-is-printed) in their place. That goes for `next`, `fix` and what else says what to do, too: an answer over MCP never tells an agent to run a command.

## Reading operations.json

`pnpm contract-2` writes it from `scripts/contract-2/`, and a test holds it to [operations.md](operations.md). A change there is a
change that callers can see.

`operations` holds one entry for each:

| Field | What it says |
| --- | --- |
| `name` | What MCP clients call it: the command's words with `_` |
| `summary`, `description` | The texts that lists and searches show |
| `kind` | `read` changes nothing. `write` is done at once. `model`, `render`, `review` and `build` are [jobs](engine.md#jobs) |
| `job` | `true`, `false`, or the name of the field that makes a read a job: `picture` of `scene show`. `waitSeconds` counts then |
| `annotations` | What MCP clients are told |
| `listed`, `listedFields` | Whether an MCP client's list has it, and which fields it shows [in full](mcp.md#the-list) |
| `person` | Only a person's: MCP doesn't offer it. The command does |
| `pack` | Whether the operation takes `pack`: `required`, `optional` or `none` |
| `cli` | The command's words in `path`, and the three below |
| `cli.items` | The list [whose fields also work as words and flags](#one-or-many) |
| `cli.positional` | The fields that words fill. With `cli.items`, each is a field of the item, or else one beside the list, such as `review` of `review submit` |
| `cli.example` | A command line that works as it stands in a POSIX shell, but for a word in capitals, such as `JOB`, which an earlier answer gives. One of `commands` has it as `example` |
| `perOwner` | A [repeated request](engine.md#the-same-request-twice) counts only for the caller that made it |
| `input` | The JSON Schema of the input that callers are shown |
| `limits` | What the input is also held to and the schema leaves out, see below |
| `rules` | What fields need of each other, in words, and what a whole call is held to, such as one of two fields |
| `examples` | A value for some of the fields, by name: for the JSON of a flag |
| `result` | The JSON Schema of the answer, or `"job"`: whatever that job's operation answers |
| `images` | Which pictures come with it |
| `notPassed` | When it counts as answered with no: exit code 8 |

`limits` goes by the field's path. `models[].name` is a field of each item, and `kinds{}` is each
value of an object with free names.

| Limit | Meaning |
| --- | --- |
| `id` | An ID in the end. Callers may give a [name](engine.md#names-and-ids) where that page says so |
| `minLength`, `maxLength` | Of a text |
| `pattern`, `format` | A text's form |
| `null` | `null` takes the setting away |
| `also` | Other words that count for one of `enum`: `{"day":"morning"}`. Where it is there, capitals don't matter in either |
| `name` | The pattern of the free names |

`commands` are the commands that aren't operations, `mcp` is what a client is told and the order of
its list, and `definitions` holds the parts that several schemas share. A schema's `$ref` names one. What the format has saved is there as
[its schema](../format-2/pack.schema.json) says, under the same name with a capital. `Running` is what any call answers whose job isn't done yet, and no `result` names it.

### Fields that any result may have

An operation's `result` leaves these out, unless they are its own:

| Field | When |
| --- | --- |
| `images` | It made pictures: their full paths. They go after a day, unless the pack keeps them |
| `imageWarnings` | [Something is wrong with a picture](#pictures) |
| `warning` | The work is done, but something around it went wrong, such as a record that couldn't be saved |
| `repeat` | `true` when this is the answer to an [earlier, equal request](engine.md#the-same-request-twice) |
| `remarks` | A text: the person has left remarks in this pack that wait for an answer. Not on the remark operations |
| `pictures` | A text: the pictures were drawn without a graphics card, so their light is plain |
