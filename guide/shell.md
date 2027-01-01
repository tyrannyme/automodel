# The command line: flags, files, output and exit codes

```sh
automodel pack create "Market" --style @style.md
export AUTOMODEL_PACK=Market AUTOMODEL_AGENT=builder
automodel model plan --models @plan.json
automodel module save market_parts --code @market_parts.ts
automodel model build Crate --code @crate.ts --note "The first version"
automodel model refine Crate --note "Wider bands" --edits @edits.json
automodel review start Crate
automodel review submit REVIEW --item Crate --verdict ready
```

- Use files for code and JSON: `--code @crate.ts` reads the file, and `--input FILE` gives the whole
  input as JSON (`-` reads it from stdin), with words and flags for what it leaves out. Quotes inside a shell argument go wrong, most of all in
  PowerShell, where `"@crate.ts"` also needs its quotes.
- A tool's name is its command with `_` between the words: `model_build` is `automodel model build`. A field is a flag:
  `triangleBudget` is `--triangle-budget`. Where a tool takes a list of items, such as `models` of `model_build`, the
  fields of one item are flags too, as above; for several, give the list: `--models @models.json`.
- `automodel model build --help` shows one command, with the shape of every JSON value and an example.
  `automodel tools WORDS` searches commands, skills and these pages.
- A flag that takes a list takes its words: `--models Crate Shelf`, `--position 3.6 2.9 6.6`.
- `AUTOMODEL_PACK` saves `--pack` each time. `AUTOMODEL_AGENT` is who you are: set it to one name for all
  your calls, so that your claims are yours.
- Piped output is one JSON value, errors too, as `{"error":{"code","message","next"}}`. A terminal gets
  text; `--json` and `--text` choose. `--help` is always text, and `guide` is unless you add `--json`.
- `imageWarnings` names each picture that is gone, broken, too large to send or of one colour, with a `next`
  that shows it better. Don't judge what you haven't seen.
- `images` are files to open. Automodel clears them after a day: `--images FOLDER` also copies them to
  a folder of yours, numbered in the order they came. For one picture under a name you choose, `scene capture` and
  `model inspect` take `--to FILE`. `--to FOLDER/` gives it its usual name there.
- A command waits until its work is done, however long. The job's ID is on stderr from the start,
  and work on several items says how far it is there: `2 of 7: Daymark`. If the command is cut off, the
  job goes on: `automodel job wait ID` picks it up, and `automodel job show ID` says how it stands right
  now. With `--no-wait` a command prints the ID and ends.

| Exit code | Meaning                                                                                   |
| --------- | ----------------------------------------------------------------------------------------- |
| 0         | Done                                                                                      |
| 1         | It failed: the message says why                                                           |
| 2         | Wrong usage                                                                               |
| 3         | Not found, or the name fits more than one                                                 |
| 4         | It needs the person                                                                       |
| 5         | Something is missing: run `automodel doctor`                                              |
| 6         | Someone else has it claimed, or changed it since                                          |
| 7         | Still running when `--wait` ran out                                                       |
| 8         | It ran and saved, but not all is well: checks or a review said no, or some of many failed |
