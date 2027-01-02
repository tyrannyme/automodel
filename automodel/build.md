# Building the headless command

Use Blood 0.0.30 and the matching [model helper archive](vendor/SOURCE.md).
The helper is a separate package. The archive contains its notices. Stage and
the WebP encoder are included as source. Blood fetches the pinned wgpu-native
archive on the first build. Keep the graphics library beside the executable
even on a machine without a graphics driver. Run `pnpm install --frozen-lockfile`
to obtain the pinned Flesh documentation and examples for the built-in guide.

## Linux x86-64

From the repository root, with Clang, LLD, binutils, curl, GNU tar, zstd
and Python 3 on the path, run

```sh
automodel/build-linux /path/to/small-linux-1a3f2d5.tar.zst
out/automodel --help
out/automodel pack list --library /path/to/a/new/library
out/automodel mcp --library /path/to/a/new/library
```

The script checks the helper digest, copies the Flesh guide, examples and
notices to `out/flesh`, then builds a release command. The first build
downloads and checks the [pinned Ubuntu packages](vendor/linux/jammy.lock)
under `$XDG_CACHE_HOME/auto-parts` (default `~/.cache/auto-parts`). The
build checks the command, helper and graphics library for glibc 2.35
compatibility before replacing any files in `out`. See
[the helper requirements](vendor/SOURCE.md) for script execution. Use
`ffmpeg` for films and store pictures, `curl` for Poly Haven and Godot for engine import checks.
The command locates its data a directory above the executable folder. Keep
`docs/contract-2`, `docs/format-2`, `guide`, `out/flesh`, `fixtures/studies`,
`fixtures/{tree,cart,lantern,rock-large}.glb`, `fixtures/LICENSE.txt`,
`automodel/licenses`, `scripts/godot_effects.gd` and `scripts/godot_pack_check.gd` there. Keep the [Stage notices](pkg/stage/THIRD_PARTY.md)
and the encoder and model helper notices with a distribution.

## Windows x86-64

To build on Windows from IR generated on Linux, run these commands from
`automodel/` with the same Blood version. The generated bootstrap needs
the import library on its link line.

```sh
mkdir -p ../out/flesh/examples
cp ../node_modules/flesh/docs/moving.md ../node_modules/flesh/LICENSE* ../out/flesh/
cp ../node_modules/flesh/examples/*.ts ../out/flesh/examples/
blood build automodel.main --dev --target x86_64-pc-windows-msvc --emit ir -o ../out/wincore
wgpu=$(awk -F'"' '/target: "windows-x64"/ {print $6}' pkg/stage/package.blood)
cp "${XDG_CACHE_HOME:-$HOME/.cache}/blood/v1/pkgs/native/$wgpu/lib/"wgpu_native.dll* ../out/wincore/
sed -i 's/"@\$rsp" blood0.res/"@\$rsp" wgpu_native.dll.lib blood0.res/' ../out/wincore/bootstrap.ps1
```

Copy the generated `wincore` and `flesh` directories to `out/` under the
Windows repository root.
With LLVM for Windows, the Windows SDK and MSVC libraries installed, run
the following in PowerShell at the repository root. Verify the Windows
helper archive against [its SHA-256](vendor/SOURCE.md) before extracting it.

```powershell
$env:CC = (Get-Command clang.exe).Source
Push-Location out/wincore
powershell -NoProfile -File bootstrap.ps1
if ($LASTEXITCODE) { throw "Link failed" }
Pop-Location
Copy-Item out/wincore/blood0.exe out/automodel.exe
Copy-Item out/wincore/wgpu_native.dll out/
tar -xf small-win64-1a3f2d5.tar.zst -C out
out/automodel.exe version --json
```

## The window

`automodel/build-window` builds the window for Linux to `out/automodel-window`, beside the command. It needs `out/automodel`,
and links against the same Ubuntu packages. In `automodel`, `BLOOD_CC="$PWD/link-window-test" blood test automodel.window`
runs its own tests with the libraries of your computer.

It is the kit's `tools/build`, which leaves the graphics library in `out/wgpu/lib`.

For Windows, `automodel/build-window windows` prepares `out/win-automodel-window` on Linux. Copy that folder to Windows, and run
its `finish.ps1` there. The result is `blood0.exe`: put it beside `automodel.exe` and `wgpu_native.dll` as `automodel-window.exe`.

`out/automodel-window --script FILE` plays a script without opening a window. Each line is a step: `size W H`, `move X Y`, `press`,
`release`, `click X Y`, `right X Y`, `wheel N`, `key K`, `let K`, `type words`, `wait MS`, `shot FILE`, `pause MS` and `file PATH`,
which answers the dialog that asks for a file, or else drops that file on the window.

## The package

`automodel/stage STAGE VERSION WINDOWS` puts the program and its data together for both systems. Then
`automodel/tools/package/linux-windows.py STAGE OUT` makes the AppImage,
the Windows setup and what the updater reads. The kit's `docs/packaging.md` says what it needs. Give `stage` a JSON file with
another `id`, `name`, `command`, `alias`, `legacy` and `repository` as its last argument to try it without touching an
installed one. A trial's `id` starts with `test.` and its `name` and `legacy` with `Trial`.

The update window of the version before says what `notes/VERSION.txt` says: the first points of the notes, as plain text. It
shows ten lines and cuts the rest, so look at it there once.

Then try the package as an MCP client does, with real pipes: `python3 automodel/tests/package.py OUT/TrialKit-x86_64.AppImage`,
and on Windows, after the setup, with the installed `trialmodel.exe` and `trialmodel.com`.

## Checking a build

From the root use Node 24 and Python 3. The conversion, rig, colors, skies, store and newcomer tests
need Pillow. The cancellation, store and concurrent editing tests require FFmpeg and graphics support.
The release test uses Godot in headless mode. The import test kills only
the processes it starts in a temporary library.

```sh
node tests/contract-2/run.ts --command "$PWD/out/automodel" --summary
python3 automodel/tests/clients.py out/automodel
python3 automodel/tests/pack_show.py out/automodel
python3 automodel/tests/open.py out/automodel  # Linux, with a stand-in window
python3 automodel/tests/documents.py out/automodel
python3 automodel/tests/staging.py out/automodel
python3 automodel/tests/clip_checks.py out/automodel
python3 automodel/tests/command.py out/automodel
python3 automodel/tests/remarks.py out/automodel
python3 automodel/tests/marked_pieces.py out/automodel
python3 automodel/tests/texture_checks.py out/automodel
python3 automodel/tests/delivery.py out/automodel
python3 automodel/tests/undoing.py out/automodel
python3 automodel/tests/helper.py out/automodel
python3 automodel/tests/shape_errors.py out/small
python3 automodel/tests/film.py out/automodel  # also needs ffprobe
python3 automodel/tests/window.py out/automodel scale
python3 automodel/tests/window_scripts.py out/automodel-window  # after build-window; needs a graphics card, opens nothing on the screen
python3 automodel/tests/convert.py out/automodel
python3 automodel/tests/parallel_reviews.py out/automodel
python3 automodel/tests/conversion_progress.py out/automodel
python3 automodel/tests/conversion_merge.py out/automodel
python3 automodel/tests/interrupted_import.py out/automodel
python3 automodel/tests/release.py out/automodel
python3 automodel/tests/godot_check.py out/automodel
python3 automodel/tests/rigs.py out/automodel
python3 automodel/tests/colors.py out/automodel
python3 automodel/tests/skies.py out/automodel
python3 automodel/tests/newcomer.py out/automodel
python3 automodel/tests/cancel.py out/automodel
python3 automodel/tests/cover.py out/automodel
python3 automodel/tests/store.py out/automodel
python3 automodel/tests/beside.py out/automodel
```

On Windows pass the path to `out/automodel.exe`. To exercise the Linux
driverless case on a machine with a working GPU, run

```sh
env -u DISPLAY -u WAYLAND_DISPLAY VK_DRIVER_FILES=/dev/null VK_ICD_FILENAMES=/dev/null \
  __EGL_VENDOR_LIBRARY_FILENAMES=/dev/null LIBGL_DRIVERS_PATH=/dev/null \
  node tests/contract-2/run.ts --command "$PWD/out/automodel" --only '^19'
```

For Blood tests and the separate crash and script probes, run from `automodel/`
after building the Linux command.

```sh
BLOOD_CC="$PWD/link-linux-test" blood test --all-errors
BLOOD_CC="$PWD/link-linux-test" blood test automodel.window --all-errors
BLOOD_CC="$PWD/link-linux" blood build automodel.probe.main --release -o ../out/probe
python3 tests/crash.py ../out/probe
python3 tests/scripts.py ../out/probe "$(realpath ../out/small)"
```

[Measurements](measurements.md) has how long the commands took.

## Planning a library conversion

Run `automodel library convert OLD --to NEW --plan --json` before offering
conversion. It reads the source and checks the destination without creating
the destination, its parent or a staging folder. The result gives `library`,
`packs` (including damaged packs), `bytes` (the source tree's logical size)
and `freeBytes` (space available on the destination volume). For an existing
format 2 library, `packs` counts only incoming packs and `already` counts IDs
present there. The byte estimate covers the whole source and cannot predict
physical allocation. Copy-on-write can reduce it and conversion creates new
metadata.

The format 1 library folder may be a symbolic link. The converter follows
it for the library contents and reads the settings and profile beside the
link. A destination inside the resolved source is refused.

For the copy itself, replace `--plan` with `--progress`. For each readable
pack, stderr gives `done`, `total`, `failed` and a pack `name` in a
JSON object. Counts include unreadable manifests from the start. The final
progress line omits `name`. A failed progress write stops conversion before
publication. If the reader closes during a pack, the next line detects it.
Starting the engine on the destination reclaims abandoned staging data.
Wait for the stdout report and exit status before opening the library.

Conversion waits for active jobs before taking the destination lock. It
adds each finished pack by renaming its folder. A retry skips IDs already
there, keeps existing settings and backups, and writes a new report.
