#!/usr/bin/env bash
# Builds the `catkit` command.
# Then installs it as pnpm would, in a folder with a space and without node_modules, and uses it
# on an empty library: a scene's picture and a release with a model it builds.
set -euo pipefail

pnpm build:cli
test "$(npm pkg get bin.catkit)" = '"bin/catkit.mjs"'
folder="$(mktemp -d)/cat kit"
mkdir "${folder}"
npm pack --pack-destination "${folder}"
tar xzf "${folder}"/catkit-*.tgz -C "${folder}" --force-local
for file in src/renderer/assets/{spectrum-icons/LICENSE,oidn/LICENSE.txt,fonts/LICENSE.md}; do
  cmp "$file" "$folder/package/$file"
done
for file in gltf-validator/{LICENSE,NOTICES}; do
  cmp "node_modules/$file" "$folder/package/cli/licenses/$file"
done
export CATKIT_USER_DATA="${folder}/user data"
cd "${folder}"
catkit() { node package/bin/catkit.mjs "$@"; }
trap 'catkit stop --force' EXIT
catkit --help
catkit guide > guide.md
test -s guide.md

export CATKIT_PACK=Market
catkit pack create Market
catkit model sample --file cart.glb
catkit scene arrange --additions '[{"modelId":"Market cart","position":[0,0,0]}]'

# An installed browser draws. CI's machines have no GPU, and the answer has to say so.
catkit doctor --text || true
catkit scene capture > capture.json
cat capture.json
if [[ -n "${CI:-}" ]]; then grep "without a GPU" capture.json; fi

echo 'import { box } from "flesh"; export default { Crate: box(1, 1, 1).stand() };' > crate.ts
catkit model plan --models '[{"name":"Crate","brief":"A crate"}]'
catkit model build Crate --code @crate.ts --note First
catkit model edit "Market cart" --role scene-support
catkit scene arrange --additions '[{"modelId":"Crate","position":[1,0,0]},{"modelId":"Market cart","position":[2,0,0],"colors":{"colormap":"#005500"}}]'
catkit pack edit --license CC0-1.0
catkit pack release --wip --to market.zip
# A ZIP holds its files' names as they are.
for file in crate.glb crate.fbx; do grep -aiq "${file}" market.zip; done
python - <<'PY'
import json, zipfile
with zipfile.ZipFile("market.zip") as archive:
    scene = json.loads(archive.read("manifest.json"))["scene"]
    assert scene["omittedModels"] == ["Market cart"]
    glb = archive.read(scene["glb"])
    document = json.loads(glb[20:20 + int.from_bytes(glb[12:16], "little")])
    root = document["scenes"][0]
    assert root["name"] == "Playground"
    assert [document["nodes"][i]["name"] for i in root["nodes"]] == ["Crate"]
    archive.extractall("project")
PY
if [[ -n "${CATKIT_GODOT:-}" ]]; then
  cd project
  echo 'config_version=5' > project.godot
  "$CATKIT_GODOT" --headless --import
  # Godot can exit successfully even when the import stopped before loading a model.
  for file in GLB/crate.glb FBX/crate.fbx Scenes/*.glb; do test -s "$file.import"; done
  cd ..
fi
