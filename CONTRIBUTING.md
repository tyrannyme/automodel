# Contributing to Automodel

## What fits

Automodel runs locally, without an account or a key. It has no AI of its own: people connect their own agents through the command or MCP.

Good contributions:

- Bug fixes, especially ones that come with a pack or a model that shows the problem.
- Anything that holds up better on a big pack: hundreds of models, scenes of 500 objects, a dozen agents at once.
- Better modeling guidance for agents, with a model it went wrong on before and right after.
- Import, export and engine checks for more formats and engines.
- Making it work better on Windows, Linux and Mac.

Out of scope:

- A hosted service, accounts, or anything the core path would need a network for.
- A chat, a language model or paid generation inside Automodel.
- An editor for pushing vertices by hand. Models are scripts, built by [Flesh](https://github.com/tyrannyme/flesh).

If you aren't sure, open an issue and ask before you build.

## Where things are

| Folder | What it has |
|---|---|
| `automodel/` | The program, in [Blood](https://github.com/anomalyco/blood): the command and the engine, and the window in `automodel/window` |
| `guide/` | What agents read, and their skills |
| `docs/contract-2/`, `docs/format-2/` | What callers can rely on, and how packs are saved |
| `tests/contract-2/` | Cases that hold the program to the contract |

`automodel/pkg`, `patches`, `tools` and `vendor` hold copies of code that other apps share. Don't change them here, because the checks compare them with the original. Open an issue instead.

## Setup

These steps are for Linux. You need Blood 0.0.30, Node.js 24.15 or later in the 24.x series or 26 or newer, and the pnpm version in [package.json](package.json). [The CI job](.github/workflows/ci.yml) and [automodel-tools.sh](.github/scripts/automodel-tools.sh) list the packages for Fedora.

```sh
git clone https://github.com/tyrannyme/automodel.git
cd automodel
.github/scripts/install-blood.sh 0.0.30
pnpm install
.github/scripts/automodel-linux.sh linux
```

The last line builds `out/automodel` and `out/automodel-window`. Give them a library of their own, so that a build you are trying never touches your packs:

```sh
export AUTOMODEL_USER_DATA=$PWD/.automodel-data
out/automodel pack restore site/public/stackable-cats.zip
out/automodel-window
```

[Building](automodel/build.md) covers Windows and the packages, and [Packages, updates and publishing](docs/packaging.md) covers the Mac.

## The checks

Run these before you push:

```sh
pnpm check  # exact versions, the guide to scripts, formatting, lint and types
.github/scripts/automodel-test.sh  # everything that CI tests, after a build
```

While you work, run only what your change can break:

```sh
(cd automodel && tools/test automodel)  # the engine's own tests
(cd automodel && tools/test window)  # the window's
node tests/contract-2/run.ts --command out/automodel --only "^05"  # some of the contract's cases
.github/scripts/automodel-test.sh window_scripts  # the window, played without a screen
automodel/tools/walk automodel/tests/walk.json --escape  # whether Esc leads out of every place; --marks tries the remarks on a model
```

[CI](.github/workflows/ci.yml) skips changes to only `site/`, `docs/*.md` or top-level Markdown. Check the links there, and run any example you change.

For changes to the guide, a tool's description or a skill, say which task you tried with an agent, and what it did before and after.

[guide/flesh.md](guide/flesh.md) ends with Flesh's own guide, which `pnpm guide` copies from `node_modules/flesh`. Edit only what stands before it, and run `pnpm guide` after moving to another version of Flesh.

## Rules

- Nothing an agent does is irreversible.
- An answer stays small however large the pack is.
- Dependency versions are exact, and scripts don't download and run packages.
- Models, textures and pictures you add need a source and a license that allows redistribution. Record them in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Pull requests

Keep each one to a single change. Say what was wrong or missing, what you did and how you checked it. Add a test when a bug could come back, and before and after pictures when something looks different.

Report vulnerabilities through the [security policy](SECURITY.md), not a public issue or pull request.
