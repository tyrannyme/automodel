#!/bin/bash
# automodel-pack.sh VERSION WINDOWS OUT: makes the AppImage and the Windows setup of what automodel-linux.sh left in out and
# automodel-windows.ps1 in WINDOWS. PRODUCT names a JSON file for a trial under another name, FEED a feed of its own.
set -euo pipefail
version=${1:?version} windows=$(realpath "${2:?windows}") to=$(realpath -m "${3:?out}")
cd "$(dirname "$0")/../.."
tools=$PWD/out/pack-tools; rm -rf "$tools" out/stage; mkdir -p "$tools"/{appimage,nsis}
tar -xzf "$(automodel/part appimage-tools "$tools")" -C "$tools/appimage"
7za x -y -bd -o"$tools/nsis" "$(automodel/part nsis "$tools")" >/dev/null; chmod +x "$tools/nsis/linux/makensis"
automodel/stage out/stage "$version" "$windows" ${PRODUCT:+"$PRODUCT"}
APPIMAGE_TOOLS=$tools/appimage NSIS_DIR=$tools/nsis python3 automodel/tools/package/linux-windows.py out/stage "$to" ${FEED:+--test-feed "$FEED"}
