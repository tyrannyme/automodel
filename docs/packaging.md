# Packages, updates and publishing

| System | File | Updates itself |
| --- | --- | --- |
| Linux | `Automodel-x86_64.AppImage` | yes |
| Windows | `Automodel-Setup.exe`, per user, no admin | yes |
| Mac with Apple silicon | `Automodel-arm64.dmg`, and `Automodel-<version>-arm64.zip` for the update | yes |

`latest.yml`, `latest-linux.yml` and `latest-mac.yml` are what installed apps read to update.

## Building

[automodel.yml](../.github/workflows/automodel.yml) builds and packs all three, and starts the packages, when
somebody starts it by hand. Only a release publishes them. Its steps are the scripts in `.github/scripts/`, which also run outside GitHub:

| Script | Where | What it makes |
| --- | --- | --- |
| `automodel-linux.sh [linux]` | Fedora 44, with `automodel-tools.sh` | the programs for Linux, and `out/for-windows.tar.zst` unless it is told `linux` |
| `automodel-test.sh [NAME...]` | the same, after it | nothing: it tests them |
| `automodel-windows.ps1 FOLDER` | Windows | links that archive, unpacked in `FOLDER`, to `FOLDER/windows` |
| `automodel-pack.sh VERSION WINDOWS OUT` | Fedora 44 | the AppImage, the setup and their feeds |
| `automodel-mac.sh VERSION OUT` | a Mac | the disk image, the zip and their feed |

The files that aren't source here, such as the model helper, come through `automodel/part`, which checks them by
`automodel/parts.sha256`. The place they come from is one line in there. `AUTOMODEL_PARTS=<folder>` takes them from a
folder instead.

`PRODUCT=<product.json>` and `FEED=<address>` pack a trial under another name, with its own uninstaller and its own
update address, beside an installed Automodel. Never try an update with the real name on a computer where somebody uses Automodel.

## CI

[ci.yml](../.github/workflows/ci.yml) runs unless only `site/`, `docs/*.md` or top-level Markdown changed: `pnpm check`, and the tests of the
formats and the contract. Started by hand, it also builds for Linux and runs everything `automodel-test.sh` tests. A runner has no
graphics card, so Mesa draws on the processor there.

## Updating

- The app asks GitHub for a newer release and says so. It downloads one only when the person clicks.
- The AppImage is replaced in place. On Windows the new setup takes the older version's place, and on a Mac the app is
  replaced by the one in the zip. Automodel opens by itself after **Restart**.
- The packs stay where they are. A library in an older format is [copied, never changed](format-2/conversion.md).
- What an older version saved in an agent's settings goes on working: no release can correct people's own files.
- `.github/scripts/automodel-setup.ps1 OLD NEW` tries the update from version 1.4.2 on a Windows where no version was ever
  installed: automodel.yml runs it.

## Releasing

Write `notes/<version>.md`, run CI by hand on `main`, and push a `vX.Y.Z` tag on a commit that passed. Then start
[release.yml](../.github/workflows/release.yml) on that tag: `gh workflow run release.yml --ref vX.Y.Z`. It runs automodel.yml with that version, checks that every file is there, and publishes the release in one step. If
anything fails before that, nothing is public.

Before that, run `automodel/tools/check-package --names <a list kept outside the repository>` on every package. It finds
names and folders that don't belong in there.
