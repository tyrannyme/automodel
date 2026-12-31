# Model scripts

Every model CatKit builds comes from a script: one TypeScript module that runs once and exports the model. This page says
what a script may use, what it is given, what comes back and what stops it, for a program that wants to run the
same scripts. The words themselves (`box`, `finish`, `moving` and the others) are Flesh's, in
[Flesh's guide](https://github.com/tyrannyme/flesh/blob/v0.10.1/docs/guide.md). `package.json` pins the version of Flesh.

[The examples](#the-examples) below are ten builds and a question, from a crate to a dressed person, and fourteen scripts that fail, each
with what it should give.

## In and out

A job has a name, the script and what the script may import. The answer is a GLB or an error.

| In | |
| --- | --- |
| `name` | The model's name. It is written in the GLB, so another name gives other bytes. |
| `script` | TypeScript source. |
| `modules` | More TypeScript sources by name: the pack's modules. |
| `palette` | Colours by name, as `#rrggbb`. `Oak` can bring `Oak shadow` and `Oak highlight`. |
| `references` | Pictures by the reference's ID, as PNG. CatKit turns JPEGs into PNGs first and refuses WebP. |
| `change` | A finished GLB that the script changes. |
| `model` | A finished GLB that the script asks about. It exports nothing, and only what it prints comes back. |

At most one of `change` and `model` is there.

| Out | |
| --- | --- |
| `glb` | The model. The same job gives the same bytes on every computer. |
| `vox` | For a model built from voxels, its grids as a MagicaVoxel file, when they fit one: `notes` say why not. |
| `printed` | What the script said with `console`, its last 4,000 characters. |
| `modules` | The names of the modules it imported, directly or through another one, in alphabetical order. |
| `report` | `notes` on what looks like a mistake, `ideas`, and measurements. |
| `wrong` | In the place of all others: what is wrong with the script, and where. |

CatKit then puts the texture coordinates a material reads first into `TEXCOORD_0`, as every GLB it saves has them.
Flesh writes them in that order already, so this changes nothing in a new model.

## What a script can import

| Import | Gives |
| --- | --- |
| `"flesh"` | Flesh's words |
| `"pack"` | `palette` and `references` |
| `"model"` | With `change` or `model`: the shapes by name as the default export, and `parts`, `clips`, `bones` and `sockets` |
| `"parts"`, `"./parts"`, `"./parts.ts"`, `"./parts.js"` | The module `parts` of the pack |

A part inside a jointed or moving group answers to its own name and to its path: `model.wheelL` and `model["gun.wheelL"]` are one shape. The keys
that `Object.keys(model)` lists are the paths with `model`, and the short names with `change`.

Modules import the same things and each other. Nothing else can be imported, with `import()` either.

- Asking `palette` or `references` for a name they don't have throws an error that lists the names they do have.
- A reference is also found by its name (`Side view`), without its ending, and in lower case with underscores (`side_view`). It has
  `width`, `height`, `png` (its bytes) and `at(across, up)`: the colour there as `#rrggbb`, from 0, 0 at the bottom left to
  1, 1 at the top right, or nothing where it is clear.

## The language

A script is a strict ES module of 2024's JavaScript with types that can be erased.

- Types are taken out, not checked: annotations, `interface`, `type`, `as`, `satisfies`, `!`, generics, `import type`. What needs code of its own is an
  error: `enum`, `namespace`, parameter properties, decorators.
- Every other character keeps its line, so that an error names the line somebody wrote.
- Scripts in use have arrow functions, destructuring, spread, template strings, regular expressions, generators, classes, `Map` and `Set`, `?.`, `??`,
  `Array.from`, `flatMap`, `at`, `Object.fromEntries`, `padStart`, `toFixed` and stable sorting.
- Flesh itself is about 12,000 lines of the same language, and needs more: private fields, `Proxy`, `Reflect`, `WeakMap`, typed arrays and `DataView`,
  `TextEncoder` and `TextDecoder` for UTF-8, lookbehind in regular expressions, `findLast`, `replaceAll`, `matchAll`, the `cause` of an error,
  dynamic `import()` and `toLocaleString("en")` for a number with commas.
- It runs to its end without waiting: there are no timers and no events. Only `import()` and top-level `await` use promises.

### The same model every time

- `Math.sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `atan2`, `exp`, `log` and `pow` are Flesh's own, because engines and computers round
  them differently.
- `Math.random`, `Date.now`, `new Date()` without a date and `performance.now` throw an error that says what to write instead, such as
  `random(seed)`.
- Everything else has to follow the standard to the last bit: `sqrt`, `fround`, the four operations on 64-bit floats without fused
  multiply-add, and numbers as text.
- `**`, `Math.hypot`, `cbrt`, `log2`, `log10` and the hyperbolic functions are still the engine's. Flesh uses `**` for whole powers, `hypot` for lengths and `log2`
  once. Rounding `hypot` another way changed no byte in seven of Flesh's own models. A script that wants to be sure writes `Math.pow` and
  `Math.sqrt(x * x + y * y)`.

### What isn't there

`process`, `require`, `module`, `fetch`, `WebSocket`, `EventSource`, `Request`, `Response`, `XMLHttpRequest`, `BroadcastChannel`, `Worker`, `navigator`, `localStorage`,
`sessionStorage`, `crypto`, `performance` and `gc` are `undefined`. A script has no disk, no network, no other programs and no clock. A program that runs scripts has to
hold that wall itself, and not count on missing names.

### What it prints

`console.log`, `info`, `warn`, `error`, `debug`, `dir`, `table` and `trace` all add to one text. Values are written as Node's `util.format` writes
them. That text is for whoever wrote the script, so another program may write values its own way, as long as all of them can be read.
A shape prints as `Shape { size: [0.1, 0.338, 0.338], low: [0.215, 0.001, -0.069], high: [0.315, 0.339, 0.269] }`.

## Flesh's kernel

Flesh's words are TypeScript, and the heavy work is in `flesh.wasm`. A program needs both and three files:

| File | Size | Read |
| --- | --- | --- |
| `flesh.wasm` | 1.9 MB | at the first shape |
| `src/fonts/letters.ttf` | 28 KB | by `text` without a font |
| `src/human/human.bin` | 1 MB, 3.9 MB unpacked | by `human`. It is Brotli. |

The module is 32-bit WebAssembly with SIMD (`v128`), bulk memory, sign extension and conversions that saturate. It has no threads, no exceptions,
no tail calls, no reference types, no relaxed SIMD and no functions with several results.

- It imports two functions from `env`. `host_reply(f, fn, i, inn, b, bn)` hands over the answer: `fn` 64-bit floats at `f`, `inn` 32-bit integers at `i` and
  `bn` bytes at `b`, in its memory. `host_refuse(at, size)` hands over an error as UTF-8.
- It exports its `memory`, which starts at 17 pages and grows up to 4 GB, `blood_alloc`, `blood_free`, one function for all work,
  `flesh_call(operation, f, fn, i, inn)`, and the mathematics above.
- Its functions take and give 32-bit integers and 64-bit floats only.
- When it traps, its memory is thrown away and the next call starts a new instance.

About three quarters of a build's time or more is spent in the kernel, and most of the rest in Flesh's TypeScript. With the kernel
compiled and the TypeScript only interpreted, the examples took 3 to 43 % longer and gave the same bytes.

## Limits

| | |
| --- | --- |
| Time | 180 seconds, or what `timeoutSeconds` says, up to 600. It counts from the start of the job, without its wait for a turn. |
| JavaScript memory | 4 GB |
| Kernel memory | 4 GB |
| Text | A script 80,000 characters, a pack's module 40,000 and 256 modules, what is printed cut to its end |
| Side by side | One for every two processor threads and every 2 GB of memory, 8 at most |

A job past a limit is ended from outside, however busy it is, and nothing is saved. Cancelling does the same. A job whose engine
is gone ends itself within a second or two. One process runs one job, so nothing is left for the next.

The examples hold 110 to 670 MB while they run, and a painted figure about 350 MB.

## Errors

An error is one text that says where, what, and what to write instead:

```text
Module legs, line 3: A leg needs a height.
  3 | if (high < 0) throw new Error("A leg needs a height.");
  called from line 3 of the script
Before that it printed:
before
```

- `Line N` is the script's, and `Module NAME, line N` a module's. The line's text follows, up to 160 characters. When a module threw, the line of
  the script that called it comes last.
- Everything a script does wrong comes back this way: a syntax error, a wrong name, an import that isn't there, an exception, a value the
  kernel refuses, nothing exported.
- To name the right word (`There is no rotate. Write .turn("x", degrees), …`) and the line, Flesh reads the engine's own messages (`x is not defined`, `x.y is not a function`,
  `… export named 'x'`, `Identifier 'x' has already been declared`) and the `stack` of the error. An engine that words these another way needs them put into this form.
- What was printed before the error follows it, its last 2,000 characters.
- The time limit is an error of its own kind, `script_timeout`, because the script may be right. All others are `failed`.

A model that builds and still looks wrong is no error: it is saved, and `notes` say what to look at.

## The examples

`tests/contract/scripts/` has a folder for each: `script.ts`, `job.json` with what goes in, and modules or pictures where it needs them.
`expected.json` has what comes out.

| | Shows | Seconds |
| --- | --- | --- |
| `01-crate` | one part, colours of the pack | 0.2 |
| `02-chair` | colour, finish and bumps baked into pictures | 0.6 |
| `03-market-sign` | modules that import each other, letters, chance from a seed, printing | 0.7 |
| `04-voxel-chest` | cubes on a grid, a clip | 0.3 |
| `05-racer` | lofts, a cut, many copies | 0.8 |
| `06-pennant` | a picture from the pack, and a function called for each painted place | 1.1 |
| `07-cannon` | parts on hinges, two clips, a socket | 2.2 |
| `08-cannon-changed` | changes `07-cannon`: a hole, a new part, a new clip | 0.8 |
| `09-gardener` | a figure with a skeleton, skin, morphs and a clip | 2.7 |
| `10-person` | a grown person from the packed body, dressed | 4.6 |
| `11-question` | asks about `07-cannon` and prints | 0.3 |

```sh
node tests/contract/scripts/run.ts                  # run all with this checkout and compare
node tests/contract/scripts/run.ts --out FOLDER     # and write each model there as NAME.glb
node tests/contract/scripts/run.ts --check FOLDER   # compare models that another program wrote there
```

A model is right when its SHA-256 is. When it isn't, the other facts say how far off it is: triangles for each part, pictures, bones
and the seconds of each clip.
