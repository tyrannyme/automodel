#!/bin/bash
# automodel-test.sh [NAME...]: checks what automodel-linux.sh built: that the kit's copies are whole, the tests in the source, the
# window by script, the contract's cases, and the scripts in automodel/tests, or only those named. It opens no window.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
export BLOOD_CPU=${BLOOD_CPU:-generic}
# Of those in automodel/tests, the ones that need no Godot and no program of their own, and measure no time.
names=(clients command coming conversion_merge conversion_progress convert delivery documents first_release interrupted_import
    marked_pieces newcomer projects remarks sorting staging store trial_build undoing upgrade window window_scripts)
(($#)) && names=("$@")
if ((!$#)); then
    automodel/part auto-blood "$root/out/parts"
    (cd automodel; tools/whole kit.lock --root . --archives "$root/out/parts"; tools/test window --timeout 30; tools/test automodel --timeout 30)
    node tests/contract-2/run.ts --command out/automodel --summary
fi
log=$(mktemp -d)
one() {
    program=$1/out/automodel; [[ $2 == window_scripts ]] && program=$1/out/automodel-window
    began=$SECONDS
    if (cd "$1/automodel"; timeout 300 python3 "tests/$2.py" "$program") > "$3/$2" 2>&1; then echo "ok $2 $((SECONDS-began)) s"
    else echo "FAILED $2"; tail -n 25 "$3/$2"; exit 1; fi
}
export -f one
printf '%s\n' "${names[@]}" | xargs -P 3 -I NAME bash -c 'one "$@"' one "$root" NAME "$log"
