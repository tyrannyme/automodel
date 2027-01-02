#!/bin/bash
# automodel-mac.sh VERSION OUT: builds Automodel on Apple silicon and packs it: the disk image, the ZIP the updater takes and what it reads.
set -euo pipefail
version=${1:?version} to=${2:?out}
mkdir -p "$to"; to=$(cd "$to" && pwd)
cd "$(dirname "$0")/../.."
helper=$(automodel/part small-mac "$PWD/out/parts")
mkdir -p out/flesh/examples
cp node_modules/flesh/docs/{guide,moving}.md node_modules/flesh/LICENSE* out/flesh/
cp node_modules/flesh/examples/*.ts out/flesh/examples/
(cd automodel; tools/build automodel automodel.main --out ../out --release; tools/build automodel-window automodel.window.main --out ../out --release)
# Apple tar needs an external zstd. Python 3.14 can unpack the verified archive itself.
if command -v zstd >/dev/null; then
    tar -xf "$helper" -C out
elif python3 -c 'from compression import zstd' 2>/dev/null; then
    python3 -m tarfile -e "$helper" out
else
    python3.14 -m tarfile -e "$helper" out
fi
rm -rf out/stage-mac; automodel/stage out/stage-mac "$version" mac ${PRODUCT:+"$PRODUCT"}
python3 automodel/tools/package/mac.py out/stage-mac "$to" ${FEED:+--test-feed "$FEED"}
# No version in its name, so that one link always leads to the newest
for image in "$to"/*-"$version"-arm64.dmg; do mv "$image" "${image%-"$version"-arm64.dmg}-arm64.dmg"; done
