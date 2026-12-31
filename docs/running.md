# Running CatKit

For development and tests, use Node.js 24.x from 24.15.0 onward or Node.js 26 or newer,
with the pnpm version in `package.json`. Godot 4.7.2 is optional.

```sh
pnpm install
pnpm dev
```

The first launch creates a sample pack. To have an agent work in it, [connect your own](mcp.md).

`node bin/catkit.mjs` is the checkout's [`catkit` command](cli.md). It draws scenes and clips in the
open app, or without one in a browser, which needs `pnpm build:page` first
([more](headless-renderer.md)).

## Windows

Use PowerShell. CatKit runs natively, without WSL.

Pack checks require
[Godot 4.7.2](https://github.com/godotengine/godot-builds/releases/tag/4.7.2-stable).
Point to the console executable for Godot. Paths containing spaces are supported:

```powershell
$env:CATKIT_GODOT = 'C:\Tools\Godot_v4.7.2-stable_win64_console.exe'
```

Pack checks use temporary Windows application data; quitting CatKit stops
the engine unless it has work. [CI on Windows](../.github/workflows/ci.yml) runs the test suite with a pinned
Godot, and rejects skipped tests.

## Models, drawing and Godot

[Flesh](flesh.md) builds, checks and draws models. It comes with `pnpm install` and needs no graphics card. Its scripts, the browser
that draws scenes and Godot run at low priority, so whatever else you do on the computer goes first.

## Data and several checkouts

Development runs keep their data in `.catkit-data/` (gitignored), so several git worktrees
can run CatKit at once. Each checkout has its own packs, engine and ports. A
new checkout copies `profile.json` from the installed app's data
directory, if there is one, on first launch. The installed app keeps its data in Electron's
user data directory for CatKit (`~/.config/CatKit` on Linux, `%APPDATA%\CatKit` on Windows).

Set `CATKIT_USER_DATA` to use another directory. One app at a time has a directory: starting a
second one brings the first up and ends. If the first was closing, an installed app opens again.

The playground bridge takes a free loopback port, saved in
`.catkit-data/ports.json` so later launches reuse it. Electron's CDP port is
also chosen freely and written by Chromium to `.catkit-data/DevToolsActivePort`, for browser
automation to attach to.

Exports open a native save dialog, which browser automation can't drive. Set
`CATKIT_SAVE_DIR` when starting a development build, and release builds and
backups save into that folder under their default file names
instead, replacing earlier files of the same name. Packaged builds always ask:

```sh
CATKIT_SAVE_DIR=/tmp/catkit-exports pnpm dev
```

`CATKIT_START_HIDDEN=1` keeps the window hidden and unfocusable while it paints on the desktop
GPU, for startup measurements and automation, in development and packaged builds. The terminal
prints `[catkit] Window ready (hidden).` at Electron's `ready-to-show` event.

## Tests

`pnpm test` and `pnpm typecheck` run locally. They build small models with Flesh itself. Those that need Godot skip without it. `pnpm check` runs the formatting, lint, version and type checks.

## Packaging

`pnpm package` builds the app into `out/`, and `pnpm make` also creates what a release holds.
[Packages, updates and publishing](packaging.md) covers both.
