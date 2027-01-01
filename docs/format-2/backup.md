# Backups, format 2

A backup is a zip with one [pack](pack.md), whole. Its name doesn't count; the app proposes `<slug>.zip`, with [the slug](pack.md#slugs) of the pack's name.

| Entry | What |
| --- | --- |
| Every file of the pack's folder | By its path in the pack, also what `pack.json` doesn't name. Not `.tmp` files, and nothing whose name starts with a dot |
| `pack.json` | The pack, without `path` in its `releases`, and with `~` for the home folder in any text |
| `remarks/*.json`, `removed/*.json`, `states/*.json` | With `~` for the home folder in any text |
| `backup.json` | [The list](#the-list) of all other entries |

The home folder is replaced where it stands alone: not after one of `A`–`Z`, `a`–`z`, `0`–`9`, `_`, `-`, `.` and `~`, nor before one of the same
without `.` and `~`. On Windows either slash and any case match.

The pack must be [valid](pack.md#a-valid-pack) and have all its files. A reference, capture or film whose file is gone is left out of the backup's `pack.json`, with what
[goes with it](pack.md#what-a-change-takes-along), and whoever asked is told which. Any other missing file makes the backup fail and names the file.

### The list

```json
{"format":"pack-backup","version":2,"createdAt":"2026-01-02T03:04:05.678Z","files":[{"path":"captures/00000001-0012-4000-8000-000000000001.png","bytes":81,"sha256":"…"},{"path":"pack.json","bytes":9120,"sha256":"…"}]}
```

`bytes` and `sha256` are of the unpacked contents. Every entry but `backup.json` is in it once.

### The zip

- Entries are deflated or stored, by any order. A writer stores what is compressed already: `.png`, `.jpg`, `.webp`, `.gif` and `.webm`.
- Names are UTF-8, with flag bit 11 set when they aren't ASCII. A reader takes every name for UTF-8. Times mean nothing.
- There are ZIP64 records where the sizes, or 65,535 entries, need them. No encryption, second disk, link, or entry for a folder.

## Restoring

A restored pack is a new pack beside the others. A backup is taken as it is or not at all, and everything that can be is checked before anything is written.

1. **The zip.** Refuse it if it has more than 1,000,000 entries or a directory over 256 MB; if an entry is encrypted, a link (Unix file type `0xA000`) or
   compressed by another method; if a name isn't UTF-8, is over 1,024 characters, or has a part that [doesn't work everywhere](pack.md#names-that-work-everywhere),
   so `..`, `\` and absolute paths too; or if two names are the same in Unicode form NFC and lower case, or one is also the folder of another.
2. **The list.** A zip with the list of format 1 is a backup in that format: [convert it](conversion.md#backups). Without either list it is no backup. A larger `version` than 2 is a newer
   one: refuse it. Refuse a list or `pack.json` over 256 MB, and a list that names other entries or sizes than the zip has.
3. **The pack.** `pack.json` must match its hash, be of a [format](pack.md#reading) that can be read, be [valid](pack.md#a-valid-pack), and have
   [all its files](pack.md#the-folder) in the list.
4. **The disk.** It must have room for all files, each rounded up by a block, and 512 MB more.
5. Unpack into `packs/.new-<new id>/`, never more of a file than the size in the list. Check each size, CRC and hash. Each GLB must pass
   [what is checked when a model is added](pack.md#limits).
6. Write `pack.json` with `updatedAt` as now and without any `path` in `releases`, and rename the folder to `packs/<new id>/`.

7. Its `olderOf` goes: it named a pack of another time. Then it goes [behind the pack it is a copy of](pack.md#projects-and-older-copies), or in front of its copies and takes over their project. For this the `updatedAt` in the backup counts, and of two that are equal the
   one that is there stays in front. Whoever asked is told which pack is in front.

If anything fails, delete the folder. No ID in the pack changes, only the pack's own. Its name stays too, unless another pack has it, ignoring case: then it is `Market (2)`, or the next number that is free,
[as in a conversion](conversion.md#into-a-library-in-use). With the number it has 120 characters at most, so a long one is cut before it. A free name stays, however long.

## Release zips

A release has the chosen version of each model, not the pack, and can't be restored. The pack knows it by its [entry in `releases`](pack.md#releases).
