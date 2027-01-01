# Library format 2

How Automodel keeps a library on disk. This page has the folders, who may write, and how. [The pack](pack.md), [remarks](remarks.md)
and [backups](backup.md) have pages of their own, and so has [the conversion](conversion.md) of a library in the older format 1.

[`fixtures/format-2/`](../../fixtures/format-2) is a library in this format. Two of its packs are what the
conversion makes of [an example of format 1](../../fixtures/format), the third has the fields that only new packs have, and the fourth is an older copy of the third.

In all of these files:

- Text is UTF-8 without a byte order mark. JSON is standard JSON, with no comments. **No field is ever `null`**: one that
  has nothing to say isn't there.
- A list is always there, also when it is empty, unless its table marks it with a `?`. A list with a `?` is never empty.
- A boolean with a `?` is there only with the one value that its table gives.
- A time is ISO 8601 in UTC with exactly three decimals and a `Z`: `2026-01-02T03:04:05.678Z`. Times
  are compared as text.
- An ID is 36 of the characters `0`–`9`, `a`–`f` and `-`. A new one is a random UUID (version 4) in lower case. IDs are compared as text.
- A colour is `#` and six hex digits in lower case, sRGB.
- A hash is SHA-256 of a file's bytes, in lower-case hex. `<version>` of a module or an effect set is its first 16 digits.
- Limits on text count Unicode characters. "MB" is 1,048,576 bytes.
- Lengths are metres and angles are degrees, everywhere but in effect files.

## The folder

| Path | What | |
| --- | --- | --- |
| `library.json` | [The format](#libraryjson) | data |
| `settings.json` | [Settings and the person's profile](#settingsjson) | data |
| `packs/<pack id>/` | [A pack](pack.md) | data |
| `deleted/<slug>-<uuid>.zip` | [A backup](backup.md) of each deleted pack | data |
| `converted.json` | [What a conversion left out](conversion.md#the-report) | data |
| `coming.json` | [The packs of an older library that are still to come](conversion.md#pack-by-pack), while there are some | data |
| `cache/` | What can be made again from the packs, such as pictures for lists, turnarounds, and FBX copies | the engine's own |
| `work/` | Work that isn't finished: jobs, claims, and reviews that wait for a verdict. Also what is needed to take back what agents did, how packs were sorted, and which projects were removed | the engine's own |
| `engine.lock` | [The engine's lock](#one-writer). Always empty | |
| `engine.json`, `engine.log` | How to reach the engine, while it runs, and what it printed | the engine's own |

"The engine's own" means that its contents aren't part of this format, and may change with any version. `cache/` can be
deleted at any time, also while the engine runs. `work/` can be deleted while it doesn't run, and only
unfinished work is lost, and the way back from what agents did.

### library.json

```json
{"format":2,"exampleMade":true}
```

`exampleMade` is `true` once the example pack was made or decided against, so that a deleted one doesn't come back. Until then it isn't there; it is never `false`.

| Found | What to do |
| --- | --- |
| no folder, or an empty one | A new library. Make this file first |
| `format` is 2 | Go on |
| `format` is 1, or no `library.json` but a `packs/` folder | A library of [format 1](conversion.md). Change nothing in it |
| `format` is a larger integer | A newer one. Refuse it and change nothing |
| anything else | Damaged, or no library. Say so and change nothing |

### settings.json

```json
{"review":{"by":"agent"},"profile":{"name":"A studio","website":"https://example.com","license":"CC-BY-4.0","about":"Small gardens."}}
```

| Field | | When missing |
| --- | --- | --- |
| `review.by` | `agent`, `person` or `off`: who decides a model's review | `agent` |
| `profile` | How the person wants to be named in a release: `name?` and `license?` up to 120 characters, `website?` up to 300, starting with `http://` or `https://` and without spaces, `about?` up to 1,000 | Nobody is named |

No file means the defaults. A damaged one is reported, never replaced.

## One writer

Only **the engine** writes in a library. The app's window and the command ask it to. It holds one lock that belongs to the system,
not to a file's contents, so it goes when the engine ends, however it ends:

| System | The lock on `engine.lock` |
| --- | --- |
| Linux, macOS | `flock(LOCK_EX \| LOCK_NB)`, on a file opened with `O_CLOEXEC`, so that no program the engine starts keeps the lock |
| Windows | `LockFileEx`, exclusive and failing at once, on the first byte, with a handle that isn't inherited |

First look at [`library.json`](#libraryjson): in a folder that isn't a library of format 2, or a new one, nothing is made, not even this file. Then open
the file, making it if it isn't there, take the lock, and read everything else, `library.json` again too, only once you have it. If somebody else has it, this library has an engine: talk to that one. Never delete `engine.lock`.

`engine.json` is written once the engine can answer, readable by its owner only, and deleted when it stops. After a crash it stays, so
what counts is whether somebody holds the lock.

**Anybody may read** the packs, remarks, settings and backups at any time, without a lock. Every file is whole or not there. A
`pack.json` can name a file that a reader finds gone only if the pack was deleted in between.

## Writing files

A file appears at its place whole or not at all. Nobody changes a file where it is.

1. Write the contents to `<name>.tmp` beside the place, over one that may be there.
2. Flush it to the disk (`fsync`; `FlushFileBuffers`; on macOS `F_FULLFSYNC`).
3. Rename it over the place.
4. Flush the folder, on systems that can.

If a step fails, delete the `.tmp` file. Under `cache/` and `work/` the flushes may be left out. On Windows a rename can fail for a moment
because another program has the file open: try again for up to a second.

Files with a hash or an ID in their names never change once they are there, except `remarks/<id>.json`.

JSON is written without spaces, and `library.json` and `pack.json` start with `{"format":2,`, so that the format can be seen without parsing the
file. A reader takes any JSON.

**An item's files come first, then the `pack.json` that names them.** A crash can leave files that nobody names. It never leaves a name without its file.

| Change | Order |
| --- | --- |
| Remove something so that it can come back | [the removal record](pack.md#removals), then `pack.json` |
| Put it back | `pack.json`, then delete the record |
| Make a remark with a picture | the PNG, then the JSON |
| Delete a remark | the JSON, then the PNG |

**Making a pack, or restoring one.** Write everything into `packs/.new-<pack id>/`, then rename the folder to `packs/<pack id>/`.

**Deleting a pack.** Write a backup to `deleted/`, rename the folder to `packs/.gone-<pack id>/`, and delete that.

**What a crash leaves.** An engine that starts deletes `packs/.new-*` and `packs/.gone-*`, and `.tmp` files right in the library's
folder, in `deleted/` and in `work/`. It deletes those in a pack's folder before its first save of that pack. Files that `pack.json`
doesn't name are harmless and stay.

## Packs

A pack is a folder of `packs/` whose name is an ID. That name is the pack's ID; no file says it again. Ignore names that start with
a dot, and all others. There is no list of packs: read the folders.

A folder without a `pack.json` that can be read is a damaged pack, or one of a [newer format](pack.md#reading). Show it with the reason and leave it as it is.

Packs are listed with `favorite` first, then by `updatedAt`, latest first, without those that stand [behind another](pack.md#projects-and-older-copies).

## Fields nobody knows

A later version may add fields without changing the format's number, so expect some you don't know. Whoever changes an object writes it back with them. An
object that is given anew as a whole replaces the old one with all its fields.
What the format doesn't say is an error for a tool that takes data from an agent, never for a reader of a saved file.
