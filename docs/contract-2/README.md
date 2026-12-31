# What callers can rely on, version 2

The next version of [the contract](../contract/README.md), to go with [library format 2](../format-2/library.md). CatKit doesn't follow it yet.
This page has what changes. [The automatic checks](checks.md) has what fails a model. [The operations](operations.md) has every operation with its input and answer, and [operations.json](operations.json) has the same [for programs](#reading-operationsjson).

**What stays:** everything in these pages that nothing here contradicts.

| Page | Stays | Changes |
| --- | --- | --- |
| [command.md](../contract/command.md) | How words, flags, `--input`, `@FILE` and values become input; what is printed; pictures; exit codes; errors; waiting; help | [Names](#names), [items](#one-or-many), `tool` and `start` go, `daemon` is `engine`, [variables](#folders) |
| [mcp.md](../contract/mcp.md) | The handshake, the list, `guide`, `find_tools`, `call_tool`, answers, errors, waiting | The tools' names. There are no aliases |
| [engine.md](../contract/engine.md), first part | Names of packs, models and the rest; owners, turns, claims, jobs, repeated requests | [The engine's life](#the-engine). The second part is gone |
| [scripts.md](../contract/scripts.md) | All of it | |

## Names

- **A tool is called what its command is**, with `_` between the words and for `-`: `model build` is `model_build`, `pack put-back` is `pack_put_back`.
- **A field is called what it holds**: `pack`, `model`, `models`, `scene`, `version`, `job`, never `packId`. All of these take a name or an ID, as [before](../contract/engine.md#names-and-ids).
- A flag is its field in kebab case, or the singular of a field that takes a list: `--model` is `models` where there is no `model`. Nothing else is tried.
- A version of a model goes by its number too, counted from 1: `--version 3`. Shots, captures, skies, notes, modules, effect sets and a scene's objects and groups go by name or ID, where their names are unique.

**In answers**, a thing has its `id` and `name` under those names. Where an answer names another thing, it does so as `{"id":"…","name":"…"}`. A version is `{"id":"…","number":3}`.
Fields that a pack has saved too are called what [the format](../format-2/pack.md) calls them, and have its units: metres, degrees, plain factors, colours with `#`.
A field that has nothing to say isn't there. No answer has `null`.

## One or many

An operation that works on things of a kind takes a list, and answers a list. There is no second operation for many, or for one.

- Fields that all of them share stand beside the list, and fields of each stand in it.
- **In a shell**, where the list holds objects, the fields of its first item also work as words and flags: `catkit model build Crate --code @crate.ts --note "First"` is
  `{"models":[{"model":"Crate","code":"…","note":"First"}]}`. With the list itself given too, by its flag or `--input`, such a flag is `bad_input`. `--input` holds the whole input as a tool takes it, so an item's fields are only in its list there. [The operations](operations.md) says which list that is.
- Each item is done or fails by itself, in the order given, and has an `error` with `code`, `message` and `next?` if it failed. The answer has the same order. When there was only one item and it
  failed, the whole call fails with that error instead. An operation marked **all or nothing** changes nothing if one item is wrong.
- Exit code 8 when an item failed and another didn't, or when one doesn't pass [its checks](checks.md), also a single one.

## Lists

`{"total":412,"items":[…],"next":"catkit model list --pack Village --from 200"}`

`total` is how many fit the question. `items` are as many of them as fit in an answer, 200 at most, or fewer where that is said. `next` is there when more follow: the call for them, a tool's over MCP. `from` is the place of the first item, from 0. An operation whose list always fits has neither `from` nor `next`.

## Changes

A change answers what it changed, as the operation that lists or shows that kind of thing does, but shorter: no script, history or long text that the caller has just sent.
Removing anything can be undone with `pack put-back`, whoever did it.

## The engine

- It is a process of its own, started by the first call that needs it, and ready at once: nothing is loaded before something asks for it. No window is needed.
- It ends when no caller is connected and no job is unfinished, and leaves nothing running. A caller is connected while its process lives: a command until it prints its answer, an MCP server until its stdin ends, the app while it is
  open. So there is no idle time to set, and a command that starts and ends an engine by itself is the usual case.
- `--no-wait` leaves a job, and with it the engine, until the job is done.
- `status`, `stop [--force]` and `--standalone` stay. `engine` runs one in the foreground until it is stopped. `start`, `daemon` and `--idle-minutes` go.
- [One lock](../format-2/library.md#one-writer) decides who is the engine. How callers reach it is not part of this contract.
- An engine of an older version ends when it can and the caller starts the new one. If it has work, the caller waits for that, and says so on stderr or in `progress`.

## Folders

`CATKIT_LIBRARY` and `--library` name the library, a folder in format 2. Without them it is `library` in `CATKIT_USER_DATA`, or else in [the app's data folder](../contract/command.md#variables). Settings are in the library, so another library has its own.

A library of format 1 is `bad_input`, with `next` naming the command that [converts it](operations.md#commands-that-arent-operations).

## Errors

The codes and exit codes stay. Where more than one could be meant:

| What happened | Code |
| --- | --- |
| The library was saved by a newer version, or its folder has other things in it and isn't a library | `damaged`. The `message` says which |
| `library convert` to a folder that has something in it | `conflict` |
| `library convert` from a folder without packs | `bad_input` |
| What is to be removed is still in use, such as a sky that lights a scene | `bad_input`, naming what uses it |
| Exporting in a format that the model has no file of, such as `vox` | `bad_input` |
| A file of the library that the work needs is gone, such as a model's when its pack is backed up | `missing`, naming the file |
| A file that the caller gave can't be used: a backup that is broken or from a newer version, a picture that isn't one | `failed` |
| No scene is named, and the pack has none | `not_found`, but for `scene arrange`, which makes one |

## Reading operations.json

`pnpm contract-2` writes it from `scripts/contract-2/`, and a test holds it to [operations.md](operations.md). It is read like [the first version's](../contract/README.md#reading-operationsjson), and these fields differ:

| Field | What it says |
| --- | --- |
| `name` | The command's words with `_`. There is no `aliases` |
| `pack` | Whether the operation takes `pack`: `required`, `optional` or `none` |
| `job` | `true`, `false`, or the name of the field that makes a read a job: `picture` of `scene show`. `waitSeconds` counts then |
| `cli.items` | The list [whose fields also work as words and flags](#one-or-many) |
| `cli.positional` | The fields that words fill. With `cli.items`, each is a field of the item, or else one beside the list, such as `review` of `review submit` |
| `limits` | As before. `null` there means that `null` takes the setting away |
| `rules` | Also what a whole call is held to, such as one of two fields |

In `definitions`, what the format has saved is as [its schema](../format-2/pack.schema.json) says, under the same name with a capital. `Running` is what any call answers whose job isn't done yet, and no `result` names it.
