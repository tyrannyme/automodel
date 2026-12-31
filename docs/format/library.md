# The library on disk

This is format 1, the one CatKit uses. [Format 2](../format-2/library.md) is to follow it.

What CatKit saves, exactly enough for another program to read and write the same library at the
same time. This page has the folders, how files are written, the locks and the small files.
[The pack](pack.md), [remarks](remarks.md) and [backups](backup.md) have pages of their own.
[`fixtures/format/`](../../fixtures/format) is a whole user data folder in this format, with every
field of a pack and a remark in use.

In all of these files:

- Text is UTF-8 without a byte order mark. JSON is standard JSON, with no comments.
- A time is ISO 8601 in UTC with exactly three decimals and a `Z`: `2026-01-02T03:04:05.678Z`.
  Times are compared as text.
- A new ID is a random UUID (version 4) in lower case. Where a schema says `"format": "uuid"`, an ID has the form
  8-4-4-4-12 in hex, with a version digit from 1 to 8 and a variant digit of 8, 9, a or b.
- A path inside a pack is relative to the pack's folder and uses `/` on every system. It is never
  absolute and has no `..`.
- A hash is SHA-256, in lower-case hex, of a file's bytes unless it says otherwise. Shortened
  hashes are its first digits.
- "Characters" are UTF-16 code units, also where a schema says `maxLength`. "MB" is 1,048,576 bytes.

## Two folders

The **user data folder** is the first of:

1. `CATKIT_USER_DATA`
2. Windows: `%APPDATA%\CatKit`, or `AppData\Roaming\CatKit` in the home folder without `APPDATA`.
   macOS: `~/Library/Application Support/CatKit`. Elsewhere: `$XDG_CONFIG_HOME/CatKit`, or
   `~/.config/CatKit` when that is unset or empty.

The **library** is the first of `--library`, `CATKIT_LIBRARY`, and `packs-data` in the user data
folder. The installed app always uses the one in its user data folder; the command and the engine take the others.

### The user data folder

| File | What | Kind |
| --- | --- | --- |
| `settings.json` | [Settings](#settings) | data |
| `profile.json` | [The person's profile](#profile) | data |
| `packs-data/` | The library, unless another is given | data |
| `settings.json.lock`, `profile.json.lock` | [Locks](#locks) | while held |
| `app.json` | `{"program":"…"}`, the path of the app that opened last | remade |
| `ports.json` | `{"playground":49152}`, the window's port on 127.0.0.1 | remade |
| `window-token` | 64 hex digits that a caller of that port sends. Readable by its owner only | remade |
| `polyhaven/` | Downloads from Poly Haven, beside the library. `CATKIT_POLYHAVEN_DIR` moves it | remade |
| everything else | Electron's own: caches, cookies, `DevToolsActivePort`, `Local Storage/` with what the window remembers of its layout | leave alone |

### The library

| Path | What | Kind |
| --- | --- | --- |
| `library.json` | [The library's format](#libraryjson) | data |
| `packs/<pack id>/` | [A pack](pack.md) | data |
| `packs/.locks/` | [Locks](#locks) | while held |
| `packs/catkit-restore-…/`, `packs/catkit-deleted-…/` | A pack that is being [restored](backup.md#restoring) or deleted | [swept](#what-a-crash-leaves) |
| `deleted-packs/<name>-<uuid>.catkit.zip` | [A backup](backup.md) of each deleted pack | data |
| `thumbnails/<pack id>/<hash>.webp` | [Pictures of models](#thumbnails) for lists | remade |
| `reviews/` | [Reviews](#reviews) that wait for a verdict | work under way |
| `effect-reviews/` | The same for effects | work under way |
| `claims.json`, `claims.json.lock` | [Who works on what](#claims) | work under way |
| `jobs/` | [Jobs](#jobs) and their pictures | kept a day |
| `engine.lock`, `engine.lock-journal` | [The engine's lock](#the-engines-lock) | while held |
| `engine.json` | [How to reach the engine](#enginejson) | while it runs |
| `engine.log` | What the engine printed. An engine that starts deletes one over 5 MB | remade |

A program that only reads and writes packs needs `library.json`, `packs/` and `packs/.locks/`. It
can ignore the rest, and everything marked remade can be deleted while no CatKit runs.

An empty library gets an example pack from the app when it has no packs, no unreadable pack folders
and no `deleted-packs` folder.

### library.json

```json
{ "format": 1 }
```

| Found | What to do |
| --- | --- |
| no file | The library is new, or older than this file. Read it as format 1. Make the file before the first change, [under its lock](#locks) |
| `format` is 1 | Go on |
| `format` is a larger integer | Refuse the library. Change nothing in it |
| anything else, or not JSON | The file is damaged. Report it and change nothing |

Check it again for every change, after taking the pack's lock.

## Packs

A pack is a folder of `packs/` whose name matches `^[a-f0-9-]{36}$`. Ignore every other name. The
folder's name is the pack's `id`, whatever the file in it says. There is no list of packs: read the folders.

| The folder has | It is |
| --- | --- |
| a `pack.json` that [can be read](pack.md#reading) | a pack |
| nothing, or only names that start with `pack.json.` | a pack that is being made. Skip it |
| other files and no `pack.json` | a damaged pack. Show its folder and leave it as it is |
| a `pack.json` that can't be read | a damaged or a newer pack. Leave it as it is |

CatKit lists packs with `favorite` first, then by `updatedAt`, latest first.

**Making a pack.** Choose an ID, take the pack's lock, and write `pack.json` before any other file
of the pack.

**Deleting a pack.** Take the pack's release lock, then its lock, and hold both until the end. Write
a [backup](backup.md) to `deleted-packs/`. Then rename the pack's folder into a new folder
`packs/catkit-deleted-<pid>-<pid namespace>-<6 letters or digits>/`, and delete that. The backup's
name is `<slug>-<new uuid>.catkit.zip`, with [the slug](pack.md#slugs) of the pack's name.

## Writing files

A file appears at its place whole or not at all. Nobody edits a file where it is, not even for one
byte: CatKit notices a change by the file's inode, size and times, and other programs read
without a lock.

1. Make the folders the file needs.
2. Write the contents to a new file beside its place. Fail if that name exists.
3. Rename it over its place.

If a step fails, delete the temporary file. On Windows a rename or a read can fail for a moment
because another program has the file open: try again up to 10 times on `EPERM`, `EACCES` or `EBUSY`,
waiting 10 ms after the first failure, 20 ms after the second and so on.

Between steps 2 and 3, flush the file to the disk (`fsync`), and an item's files before the `pack.json` that names
them. Otherwise a power cut soon after a save can leave an empty file at the place. CatKit leaves this out for what
can be lost without harm: `engine.json`, `claims.json`, `jobs/`, and the other files of a pack while it
restores a backup.

The temporary name is `<name>.<pid>-<place>-<random>.tmp`, such as `pack.json.4821-1f0c9a3e-77b2d410.tmp`:

- `<pid>` is the writer's process ID in decimal.
- `<random>` is 8 random hex digits.
- `<place>` is the first 8 hex digits of the hash of `<host name> <pid namespace>`, as text with one
  space between them. The namespace is the number in the link `/proc/self/ns/pid`, and `0` where
  there is no such link.

[Backups leave these files out](backup.md#entries) and CatKit sweeps them.

JSON is laid out in two ways:

| | Whole files | Records |
| --- | --- | --- |
| Used for | every file of a pack, thumbnails and zips, except the records | `library.json`, `settings.json`, `profile.json`, `app.json`, `engine.json`, `claims.json`, job records, waiting reviews, and in a pack `remarks/*.json` and `removed/*.json` |
| JSON | `pack.json` has no spaces and no line end | indented by 1 space, with a line end |
| File mode | the default | 0600: only its owner reads it |

Whitespace in the records and their order of fields mean nothing to a reader.

`ports.json`, `window-token` and Poly Haven's lists are the exceptions, written in place.

### Order

An item and its files are saved so that a crash leaves files nobody names, never a name without its
file:

1. Write every new file beside its place, without the lock. This can take long.
2. Take the pack's lock and read `pack.json`.
3. Rename the files to their places.
4. Write `pack.json`. The item exists from here on.
5. Release the lock.

If step 2, 3 or 4 fails, remove the new files again, but none that was already there.

| Work | Order inside the lock |
| --- | --- |
| Remove an item so that it can come back | the [removal record](pack.md#removals), then `pack.json` |
| Put it back | `pack.json`, then delete the record |
| Delete a document's files | `pack.json`, then the files |
| Delete a sky's files | `pack.json`, then the files |
| Save an effect set | `effects/versions/…`, then `effects/<set>.fx.json`, then `pack.json` |
| Save a remark with a picture | the PNG, then the JSON |
| Delete a remark | the JSON, then the PNG |

### What a crash leaves

| Left behind | Who removes it, and when |
| --- | --- |
| Temporary files in a pack | Each CatKit process, once per pack, after its first save of `pack.json`: every file under the pack's folder with that form of name, its own `<place>`, and a `<pid>` that no longer runs |
| Temporary files right in the library's or the user data folder, and those under `jobs/`, `reviews/` and `effect-reviews/` | An engine that starts, by the same rule |
| Temporary files of older versions, `<name>.<random>.tmp` | Nobody. Backups leave them out. They can be deleted while no CatKit runs |
| New files that `pack.json` doesn't name | Nobody. They are harmless, and backups carry them |
| `packs/catkit-<kind>-<pid>-<pid namespace>-<6 letters or digits>/` | An engine that starts, and every restore: those with this namespace and a `<pid>` that no longer runs. `<kind>` is lower-case letters and `-` |
| Folders of the same form in the system's temporary folder | The app and the engine, when they start |
| Locks, their temporary files and guards | [The next one to take the lock](#a-dead-holder) |

## Locks

Every change to a file in a pack's folder happens under that pack's lock: `pack.json`, remarks,
removal records, pictures. Read the file you will change after you have the lock, never before.
Reading alone needs no lock.

| Lock file | Protects | Held |
| --- | --- | --- |
| `packs/.locks/<pack id>.lock` | the pack's folder | for one read, change and write: moments |
| `packs/.locks/<pack id>.lock.release` | the pack against deletion while a release is built from the window, and against a release while it is deleted | for all of that, up to minutes |
| `packs/.locks/library.lock` | making `library.json` | moments |
| `claims.json.lock` | `claims.json` | moments |
| `settings.json.lock` | `settings.json`, in the user data folder | moments |
| `profile.json.lock` | `profile.json`, in the user data folder | moments |

They are all taken the same way. When you need more than one, take the release lock, then the
pack's lock, then `library.lock`. Nothing else is taken while another is held, except that copying
between packs reads the source without its lock.

A change under a pack's lock starts with these checks, in this order: `library.json`, made if it is
missing, then the pack's `schemaVersion`. A newer CatKit marks the library before it converts a
pack, so a program that checks after it has the lock can't write by old rules.

### What a lock file says

```text
lock=0b2f3c1e-5b0c-4a55-9d53-0d8a2f6f6a11
pid=4821
start=918273
host=workshop
pidns=4026531836
boot=6b0c6c0e-3f0e-4f0e-8d0e-2f6f6a110b2f
timens=4026531834
machine=9d1c5f0a7be2364c
end=1
```

One `name=value` a line, in this order, with a line end after the last.

| Line | Value | Where |
| --- | --- | --- |
| `lock` | a new UUID each time a lock is taken | always |
| `pid` | the holder's process ID | always |
| `start` | when that process started: field 22 of `/proc/<pid>/stat`. Count fields after the last `)` | Linux |
| `host` | the host name with each run of whitespace as one `_`, or `unknown` when it is empty | always |
| `pidns` | the number in the link `/proc/self/ns/pid` | Linux |
| `boot` | `/proc/sys/kernel/random/boot_id` | Linux |
| `timens` | the number in the link `/proc/self/ns/time` | Linux, where it exists |
| `machine` | the first 16 hex digits of the hash of `catkit <id>`, where `<id>` is the 32 hex digits in `/etc/machine-id`, or else in `/var/lib/dbus/machine-id` | Linux, where either file has them |
| `end` | `1`. Without this line the file isn't whole | always |

Write `start`, `pidns`, `boot` and `timens` only on Linux. `pidns`, `boot` and `timens` go together:
leave all three out if the first two can't be read, and `machine` with them. Locks of older versions
have no `machine`.

### Taking a lock

1. Make the folder. Write your lines to `<lock file>.<pid>-<random>.tmp`, mode 0600. `<random>` is
   any lower-case letters and digits.
2. Make a hard link from it to the lock file. If that works, you have the lock.
3. If the lock file exists, somebody else has it.
4. If the disk has no hard links (`EPERM`, `ENOTSUP`, `EOPNOTSUPP`, `ENOSYS`, `EISDIR`), create the
   lock file so that it fails if it exists, then write your lines. If writing fails, delete it.
5. Delete the temporary file in any case.

When somebody else has it, try again, never more than 25 ms apart, for 5 seconds. Whenever the lock file's
contents change to another holder's, the 5 seconds start again, up to 10 seconds in all. Then look
[whether the holder is dead](#a-dead-holder), and no sooner: the lock of a dead holder costs the first one who meets it 5 seconds. If it isn't dead, give up: the pack is busy. CatKit tries
the release lock once and doesn't wait.

**Releasing.** Read the lock file. If it holds exactly your lines, delete it. Otherwise leave it.

Once you have the lock, you may clear what dead processes left beside it: files that start with the
lock file's name and a `.`, and that end in `.tmp` or contain `.break-`, by the same rule of a dead
holder. Never take another file, such as `<pack id>.lock.release`, for a leftover.

### A dead holder

A lock is never taken over because it is old: its holder may be paused, and goes on writing when it
wakes. It is taken over only when its holder is certainly gone:

1. There is a line `end=1`. If not: **not known**.
2. `host` is this machine's. If not: **not known**.
3. `pid` is a positive integer. If not: **not known**.
4. On Linux, `machine` is there and this machine's own, and `boot` is there and another than now: the
   machine has started again since, so every process of then is **gone**, in a container too. Without
   `machine`, another `boot` proves nothing: containers and copied disks on several machines can share a
   `host`.
5. On Linux, `pidns`, `boot` and `timens` are all this process's own, and the same ones are missing.
   If not: **not known**. On other systems, if any of the three is there: **not known**.
6. No process has that ID: **gone**. One has it that you may not ask about (`EPERM`): it **runs**.
7. On Linux, `start` is there and that process started at another time: **gone**.
8. Otherwise it **runs**.

Remove the lock of a holder that is **gone** like this, so that two waiters can't remove a lock that
a third has just taken:

1. Create a guard, `<lock file>.break-<the first 16 hex digits of the hash of the lock file's contents>`,
   in the same way as a lock, with your own lines in it.
2. If the guard exists, somebody is at it. If the guard's own holder is gone, remove the guard by
   these same steps and create yours. Otherwise wait for the lock again, as from the start, three
   times at most.
3. Read the lock file again. If its contents are still the ones you judged, delete it.
4. Delete your guard, and take the lock like anybody else.

A lock whose holder isn't known stays. CatKit then tells the person which file to delete.

### The engine's lock

One engine at a time works on a library, and holds `engine.lock` until it ends. The system holds
this lock, not the file: the file stays empty, and nobody has to recognise a dead holder.

It is SQLite's lock. CatKit opens `engine.lock` as a SQLite database, runs
`PRAGMA busy_timeout = 0; BEGIN EXCLUSIVE`, and never ends that transaction. Result code 5
(`SQLITE_BUSY`) means that another engine has the library; any other error is an error. SQLite may
make `engine.lock-journal` beside it. Without SQLite, on Linux and macOS, the same lock is a
POSIX write lock (`fcntl`) on the 512 bytes from byte 1,073,741,824.

It guards the running of jobs, claims and reviews, not the packs. The app and other programs change
packs while an engine runs, with the packs' locks. Take `engine.lock` only to be the engine.

## Telling the window

The app's window doesn't watch the disk. It shows a pack as it was until it saves the pack itself or is
told that the pack changed. Tell it after each change, once the lock is released:

```text
POST http://127.0.0.1:<playground in ports.json>/pack-changed
Authorization: Bearer <the contents of window-token>
Content-Type: application/json

{"packId":"00000001-0000-4000-8000-000000000001","tool":"edit_pack"}
```

`tool` is optional: 1–64 lower-case letters, digits and `_`, a name for the change in the window's undo
history. The answer is 204 without a body. No answer within 2 seconds means that no window is open, which is
fine: the change is saved. Both files are in the user data folder and stay when the app closes.

## Settings

`settings.json`, in the user data folder. No file means the defaults.

```json
{
 "review": {
  "by": "agent"
 }
}
```

| Field | Values | Default |
| --- | --- | --- |
| `review.by` | `agent`, `person` or `off`: who decides a model's review. Older files may have `model`, which means `agent` | `agent` |

Change it under `settings.json.lock`. Keep every field you don't know, at both levels. A file that
isn't JSON, or has another value in `review.by`, is damaged: report it and don't replace it.

### Profile

`profile.json`, in the user data folder: how the person wants to be named in a release. Every field
is optional text without spaces around it, and an empty one is left out.

| Field | Limit |
| --- | --- |
| `name` | 120 characters |
| `website` | 300 characters, starting with `http://` or `https://`, no spaces |
| `license` | 120 characters: the licence they usually give |
| `about` | 1,000 characters |

A missing or damaged profile, or one over a limit, reads as empty. Saving replaces the whole file
under `profile.json.lock`, and CatKit drops fields it doesn't know.

## The engine's files

These belong to the engine. Another engine that takes over a library reads them; other programs
have no need to.

### engine.json

```json
{
 "port": 49153,
 "pid": 4821,
 "token": "9f…64 hex digits",
 "protocol": 1,
 "version": "1.2.0",
 "built": 1767322800000,
 "startedAt": "2026-01-02T03:00:00.000Z"
}
```

`port` is on 127.0.0.1. `token` is what callers must send. `built` is when the engine's program file
was written, in milliseconds since 1970: the later of two builds of a version is the newer one. The
engine writes the file when it can answer, and deletes it when it stops if `token` is still its own.
After a crash the file stays, so a reader must expect that nobody answers. A damaged file counts as
a missing one.

### Claims

`claims.json` is a list. A damaged or missing file is an empty list.

```json
[
 {
  "kind": "model",
  "id": "00000001-0001-4000-8000-000000000001",
  "packId": "00000001-0000-4000-8000-000000000001",
  "owner": "claude",
  "note": "Rebuilding the hinge",
  "expiresAt": "2026-01-02T03:30:00.000Z"
 }
]
```

`kind` is `pack`, `model`, `scene` or `module`. `id` is the item's ID, a module's name, or for `pack`
the pack's ID. A claim ends 30 minutes after its owner last changed the item; leave out ended ones
when you write. A claim on a pack stands against everything in it. Claims stop the engine's other
callers, not the person in the app.

### Jobs

`jobs/<job id>.json` is the record of one piece of longer work, and `jobs/<job id>/` its pictures.
`jobs/shown/` has pictures of calls that weren't jobs. A record is deleted with its folder a day
after the job ended.

| Field | Type | |
| --- | --- | --- |
| `id` | text | `job-` and the first 12 hex digits of the hash of the JSON text `["<owner>","<requestId>"]`, without spaces. A random UUID stands in for a missing `requestId` |
| `operation`, `label`, `owner` | text | what runs, what it is about, and who asked |
| `packId`, `modelIds`, `requestId` | optional | what it works on, and the caller's own name for it |
| `inputHash` | text | the first 16 hex digits of the hash of the input as JSON without spaces, with the fields of every object sorted |
| `state` | text | `queued`, `running`, `done`, `failed`, `cancelled` or `interrupted` |
| `createdAt`, `startedAt`, `finishedAt` | time | the last two once they happened |
| `saved` | optional list | `{modelId, revisionId}` of each version it saved. They stay whatever the job's end was |
| `result` | optional | `data`, and optionally `passed`, `images` (`{path, mimeType}`) and `warning` |
| `error` | optional | `code`, `message`, and optionally `next` and `details` |

An engine that starts marks every `queued` and `running` record as `interrupted`. A version names the
job that saved it in `jobId`.

### Reviews

`reviews/review-<8 hex digits>.json` is a review that waits for a verdict. It has `id`, `packId`,
`mode`, `scope`, `by` (`agent` or `person`), `owner`, `createdAt`, `candidates` with the version and
[keys](pack.md#reviews) of each model, `images` with paths in the pack, `briefs` with what each
model was held to, and in older ones `reviewer`. After its last verdict, or after 7 days, it is deleted, and
`reviews/finished/<id>.json` keeps `packId`, `images`, and `briefs` with only the `id` and `name` of each model.
`effect-reviews/fx-<uuid>.json` has `packId`, `set`, `effects` and `version`, and is deleted with its
verdict. The verdict itself goes into the pack.

## Thumbnails

`thumbnails/<pack id>/<key>.webp` is a picture of a model for lists, up to 2 MB. `<key>` is the first
32 hex digits of the hash of this text, where `␀` is a zero byte:

```text
1␀<the GLB's path in the pack>␀<device>:<inode>:<size>:<modified>:<changed>
```

The five numbers are the file's own, in decimal, the last two in nanoseconds since 1970. A copied or
rewritten file therefore has no thumbnail until the app makes one. Nothing removes old ones.
