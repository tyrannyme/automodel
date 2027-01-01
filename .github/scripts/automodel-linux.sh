#!/bin/bash
# Builds the command and the window for Linux, and prepares both for Windows in out/for-windows.tar.zst, which
# automodel-windows.ps1 finishes there. With the word `linux` it stops before Windows.
set -euo pipefail
cd "$(dirname "$0")/../.."
parts=$PWD/out/parts
small=$(automodel/part small-linux "$parts")
automodel/build-linux "$small"
automodel/build-window
if [[ ${1:-} == linux ]]; then exit; fi
small_windows=$(automodel/part small-win64 "$parts") device=$(automodel/part auto-device-win64 "$parts")

to=$PWD/out/for-windows
rm -rf "$to"; mkdir -p "$to/device"
tar -xzf "$device" -C "$to/device"
AUTO_DEVICE_DIR=$to/device automodel/build-window windows
mv out/win-automodel-window "$to/window"
(cd automodel; blood build automodel.main --release --target x86_64-pc-windows-msvc --emit ir -o "$to/command")
cp "$to"/device/wgpu_native.dll{,.lib} "$to/command/"
grep -q '"@$rsp" blood0.res' "$to/command/bootstrap.ps1"
sed -i 's/"@\$rsp" blood0.res/"@$rsp" wgpu_native.dll.lib blood0.res/' "$to/command/bootstrap.ps1"
cp automodel/tools/windows/finish.ps1 "$to/command/"
mkdir "$to/helper"; tar -xf "$small_windows" -C "$to/helper"
rm -rf "$to/device"
tar --zstd -cf out/for-windows.tar.zst -C "$to" .
