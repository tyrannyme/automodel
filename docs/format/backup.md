# A backup

A backup is a zip with one [pack](pack.md) in it, whole. CatKit names it `<slug>.catkit.zip`, but only what is
in it counts.

## Entries

```text
models/00000001-…/00000001-….glb
modules/planks/5f0c….ts
…
pack.json
catkit-backup.json
```

| Entry | What |
| --- | --- |
| Every file of the pack's folder | By its path in the pack. Also files that `pack.json` doesn't name |
| `pack.json` | The pack, [without this computer's folders](#what-is-left-out) |
| `catkit-backup.json` | [The list](#the-list) of the entries |

CatKit writes `pack.json` next to last and `catkit-backup.json` last. A reader finds them by name, in any order.
There are no entries for folders. Empty folders are lost.

### What is left out

| In the pack | In the backup |
| --- | --- |
| Files or folders called `.env`, `.env.*`, `providers.json`, `credentials.json` or `secrets.json`, in any case | Nothing |
| [Temporary files](library.md#writing-files): names that end in `.<pid>-<8 hex digits>-<8 hex digits>.tmp`, or in `.<8 hex digits>.tmp` as older versions left | Nothing |
| A file `catkit-backup.json` in the pack's folder | Nothing |
| A symbolic link, or a name that [doesn't work everywhere](pack.md#names-that-work-everywhere) | The backup fails |
| `sessionId` of each of `threads` | `null` |
| `path` of each of `releaseHistory` | Left out |
| The library's folder in any text of `pack.json` | `…` |
| The home folder in any text of `pack.json` | `~` |
| The same two in `.json` and `.jsonl` files under `checks/`, `chat-memory/`, `remarks/` and `removed/` | The same. The file becomes compact JSON, or for `.jsonl` a value a line. A line, or a whole `.json` file, that isn't JSON stays as it is, with its folders |

A folder is replaced only where it stands alone: not before one of `A`–`Z`, `a`–`z`, `0`–`9`, `_` and `-`, nor after one
of those or `.`, `~`. Other letters don't count. Names of fields never change. Either kind of slash matches, one or more of them, and on Windows any case.

A reference, capture or film whose file is gone is left out of `pack.json`, with a capture's name, scene and place as the
cover. CatKit says which. The rest of the pack must be one [that could be restored](#what-packjson-must-hold); otherwise the backup fails. The
lock isn't held. A file that goes while the backup is made is left out, if the pack doesn't need it.

### The list

```json
{"format":"catkit-project-backup","version":1,"createdAt":"2026-01-02T03:04:05.678Z","files":[{"path":"captures/00000001-0012-4000-8000-000000000001.png","bytes":81,"sha256":"…"},{"path":"pack.json","bytes":9120,"sha256":"…"}]}
```

| Field | |
| --- | --- |
| `format` | Always `catkit-project-backup` |
| `version` | 1 |
| `createdAt` | time |
| `files` | Every entry but this one: `path`, `bytes` unpacked, and the hash of the unpacked contents |

### The zip

- Entries are deflated, or stored: CatKit stores empty files and `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.mp4`
  and `.webm`. No other method is read.
- Names are UTF-8, with flag bit 11 set when they aren't ASCII. A reader takes every name for UTF-8.
- Times are UTC and mean nothing.
- ZIP64 records are there where the sizes, or 65,535 entries, need them.
- There is no encryption, no second disk, and no link.

It is written beside its place under a temporary name, flushed to the disk, and then renamed.

## Restoring

A restored pack is a new pack beside the others. Everything that can be is checked before anything is
written.

**The zip.** Refuse it if

- it has more than 1,000,000 entries, or a directory over 256 MB;
- an entry is encrypted, a link (its Unix file type is `0xA000`), or compressed by another method;
- a name isn't UTF-8, is over 1,024 characters, or has a part that [doesn't work
  everywhere](pack.md#names-that-work-everywhere). So `..`, `\`, absolute paths and entries for folders are refused;
- two names are the same in Unicode form NFC and lower case, or a name is also the folder of another.

**The list.** Refuse the zip if

- there is no `catkit-backup.json`, or its `format` is another: it is no backup;
- its `version` is over 1: a newer CatKit made it. Any other than 1 isn't supported;
- `catkit-backup.json` or `pack.json` is over 256 MB;
- a path is in it twice, isn't in the zip, or names `catkit-backup.json`;
- an entry isn't in it;
- a size differs from the zip's. The hashes are checked as each file is unpacked.

**The pack.** `pack.json` must match its hash, have a [`schemaVersion`](pack.md#reading) that can be read, and [hold what it
must](#what-packjson-must-hold).

**The disk.** It must have room for all files, each rounded up by a block, and 512 MB more.

Then

1. choose a new ID for the pack;
2. in `pack.json`, set `id` to it, `updatedAt` to now, each `sessionId` of `threads` to `null`, and remove
   each `path` of `releaseHistory`. If a thread's `id` was the pack's old ID, or `activeThreadId` was, change it too.
   All other IDs stay;
3. unpack into `packs/catkit-restore-<pid>-<pid namespace>-<6 letters or digits>/`, never more than the size in the list.
   Files under `chat-memory/<old id>/` go to `chat-memory/<new id>/`. Check each size, CRC and hash;
4. check each `.glb` and `.gltf`, and each version's file: refuse the backup if one is over 80 MB, names a file outside itself,
   has nodes that hang from themselves or over 1,000 deep, or draws more than 50 million vertices and triangle corners.
   One that is just damaged is kept, and can't be opened;
5. write `pack.json`, without [what can't be saved](#what-is-left-out-of-a-restored-pack), and flush it to the disk;
6. take the new pack's [lock](library.md#locks) and rename the folder to `packs/<new id>/`.

If anything fails, delete the folder. Nothing in the library has changed then.

Unknown fields and unknown files come back as they were.

### What pack.json must hold

More than [reading a pack](pack.md#reading) asks for. "Here" means that the list has the file.

| Part | Must hold |
| --- | --- |
| IDs | The pack's, and those of models, versions, scenes, references, documents, notes, threads, and the scenes in `captureScenes`: `^[a-f0-9-]{36}$`. Objects, groups, palettes, jobs, and the references of a version: `^[\w-]{1,100}$` and a name that works everywhere |
| `name`, and the names of models, scenes, references, documents, skies and releases | Text |
| `references`, a model's `references` | `id`, `name`, `note`, and the file here |
| `captures`, `annotations`, `chatImages`, `films` | The files here |
| `documents` | All fields but `createdAt`; `source`, `text.json`, and for a PDF every page from 1 to `pageCount` here |
| `models` | `brief`, `tags`, `status`, `role` as in [Models](pack.md#models); a `folder` in its normal form |
| `revisions` | `note` and `source` are text. The GLB is here, under `models/`, ending in `.glb`; the script, Blender and VOX files are here with their endings; each of `modules` is here, with its name in its path |
| `selectedRevisionId` | `null`, or one of the model's versions |
| `modules` | A usable name, and the file here with that name in its path |
| `effectSets` | `name`, `version`, `effects`, and the version's file here |
| `scenes` | At least one. `background`, `ground`, `lighting` and `camera`; each object has a model of the pack, `position`, `rotation` and `scale` as finite numbers |
| `environment`, `terrain`, `water`, `lights`, `particles`, `effects`, `postprocessing`, `groups`, `colors` | All their limits in [Scenes](pack.md#scenes), with a UUID for each light and emitter. An `hdri` is one of `hdris`. An effect's `set`, `effect` and `attach.to` needn't exist |
| `hdris` | `name`, `path` in its form, and both files here |
| `palettes`, `notes` | All their limits, but not how many notes there are |
| `threads` | `id`, `title`, `scope`, `chat` with `id`, `role`, `text` and `createdAt`, and `sessionId`, which is text or `null` |
| `releaseHistory` | `version`, `createdAt`, `fileName`, `bytes` and `sha256`; each piece's `modelId`, `name` and `revisionId` |
| `license`, `releaseNotes`, `captureNames` | Text |
| `keepPartNames`, `releaseFbx` | Booleans |
| `showcaseSceneId`, `activeThreadId` | An ID, if there. It needn't exist |

Everything else is taken as it is, in range or not. That goes for `sample`, `styleNotes`, `coverCapture`,
`triangleBudget`, `collision`, `noTextures`, `provenance`, `polyhaven`, an object's `hidden` and `part`, a scene's
`cameraFov`, `cameraProjection` and `cameraViewHeight`, a sky's numbers, the length of `license` and `releaseNotes`, and all times
but a film's. So a reader must not trust them more than those of any other pack.

`null` in a field that is checked is refused, except in those where [older packs](pack.md#older-packs) have it.

### What is left out of a restored pack

A later save would fail over these, and the pack can do without them. CatKit restores the rest and says what
it left out: in the window, and to an agent in `leftOut`, up to 20 of them. The files stay.

| Left out | When |
| --- | --- |
| A model's `acceptance` | It isn't as in [Models](pack.md#models) |
| One of a model's `reviews` | `mode`, `revisionId`, `verdict`, `defects`, `reviewer` or `at` is missing or wrong |
| One of a scene's `shots` | It isn't as in [Shots](pack.md#shots), or an earlier one has its `id` |
| An object's `attached` | It lacks `to` or `spot`, names an object that isn't in the scene, or closes a circle. The object stays where it is |
| One of a scene's `effects` | `effectSets` has no such effect, or it hangs from an object that isn't in the scene |
| One of `films` | It isn't as in the schema |
| `world` | It isn't as in the schema, or its scene has no such shot |

A list that isn't one counts as a bad item.

## Older backups

There is one version of this format. An older backup differs only in the pack in it, which can be [an older
pack](pack.md#older-packs), with Python scripts, Blender files and a chat. All of that is restored as it is.

## Release zips

A release is made to be used without CatKit. It has the chosen version of each model, not the pack, and
can't be restored. All that a pack knows of it is [an entry of `releaseHistory`](pack.md#release-records), with the zip's
name, size and hash, and the version of each model that went in. To find whether a zip is that release, compare its
hash. [Releases](../releases.md#releases) says what is in one.
