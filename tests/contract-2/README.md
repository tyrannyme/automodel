# Cases that hold a program to the contract, version 2

`docs/contract-2` says what callers of CatKit will be able to rely on. These cases check it on any
program. No program in this repository follows it yet, so you have to name one:

```sh
node tests/contract-2/run.ts --command ./catkit                    # every case
node tests/contract-2/run.ts --command ./catkit --only "^0[1-4]"   # the files 01 to 04
node tests/contract-2/run.ts --command ./catkit --summary          # how far each case came
```

The runner is that of [version 1](../contract/README.md), and so is everything that this page doesn't
mention: the other flags, how a case is written, and what an expected answer can say.

`pnpm test` doesn't run the cases. `tests/contract-2.cases.test.ts` checks them by reading: that each
command, flag, field and answer is one of `docs/contract-2`, and that each command has a case.

## For a program that isn't finished

The files are numbered, and the cases run in that order: first what a program says about itself, then
reading, then changing, then building, and drawing near the end. Many cases start from the
[example library](../../fixtures/format-2), so reading can be tried before anything can be made.

`--summary` prints one line for each case, such as `06-models: planned and edited: 3 of 12, then
model edit`: three steps went right, and the fourth, a `model edit`, didn't. At the end it counts which
commands the cases stopped at: the first of those holds up the most cases.

## What differs

- **The library** of a case is an empty folder, `library` in `CATKIT_USER_DATA`.
- **No answer has a `null`**, and an `error` in one of `items` has a known code and a message.
- **Nothing is left running.** At the end of a case, every process that it started must be gone within
  5 seconds after the last caller, unless a job was left that no step saw the end of. A process counts
  if it has the case's variables or a file open in its folder. Only Linux can be asked for that; on
  other systems the check is left out.
- `needs` can be `renderer`, a program that can draw; `no renderer`; or `linux`. The first two go by the
  check in `doctor` called `Renderer` or `Browser`.

These are new in a step:

| Field   | What it does                                                                                                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `run`   | Can also be one text that an answer gave, such as its `next`: `"${next}"`                                                                                                                                          |
| `gone`  | Waits up to this many seconds until no process of the case is left. Linux only                                                                                                                                     |
| `kill`  | Kills the process with this number, if it is one of the case's. Linux only                                                                                                                                         |
| `exit`  | Can be a list of codes, where the contract allows more than one                                                                                                                                                    |
| `write` | `{"copy": …}` takes folders too. `{"set": {"models.0.name": …}}` changes single fields of a JSON file that is there. `{"times": 100, "json": …}` writes a list with 100 of these, with the number of each for `$n` |
| `files` | For a folder: `{"names": […]}` is all that is in it, and `{"like": "fixtures/…"}` means the same files as in that one. JSON is compared by what it says, and a WebP only has to be one                             |

`files/every-field-1.zip` is a backup of the first pack of [the example of format 1](../../fixtures/format),
made with `pack backup` of version 1.
