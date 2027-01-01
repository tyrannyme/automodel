# Measurements

On Linux x86-64, with a warm filesystem cache, in milliseconds. Each number is the median of five processes after one
warm-up. Timing starts before the command does and ends when it exits, including reading stdout. The list and build
commands use `--standalone`. These are runs on a shared computer, so other work affects them.

| Command | Time |
| --- | ---: |
| version --json | 1.17 |
| pack list, empty library | 3.17 |
| pack list, 300 example packs | 5.48 |
| model build, one box | 212.49 |

Over MCP, the first list took 21.59 ms in an empty library and 232.88 ms in the one with 300 packs, including connecting to
the engine. The next ten took medians of 2.14 and 2.16 ms. The engine keeps summaries in memory and drops them when it ends.
No index is saved on disk.

## Editing 300 models in one call

A synthetic pack held 889 model records, each with one imported version.
Their names ran from `Sandstone wall panel with small arch 0000` through
`Sandstone wall panel with small arch 0888`. The test gave
`model edit --standalone --json --edits` one edit with the last 300 IDs
or names in `models`, changing `folder` on every call. It checked the
saved folders, the total of 300 and the 50 rows in the answer.

On Linux, the median of three fresh processes after one warm-up, including
parsing the reply, was 18.5 ms by ID and 20.0 ms by name. The command
indexes names and IDs once for a batch and replaces the pack's model list once. These times exclude importing
or rendering geometry.

## Converting review pictures

With reflinks, converting a two-pack library with 64 generated 512 × 512 reviews took a median of 184 ms, including startup
and durable writes. `python3 automodel/tests/parallel_reviews.py out/automodel --bench` runs it. The PNGs keep their bytes, up
to eight packs are copied at once, and the volume is flushed before the new library appears.
