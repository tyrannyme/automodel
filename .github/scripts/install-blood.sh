#!/bin/sh
# install-blood.sh [VERSION]: installs the Blood compiler through Blood's own installer: the one `relay/` is built with, or the one
# of `automodel/`. The installer checks the toolchain against the release's checksums; this checks the installer.
set -eu

version=${1:-0.0.25}
case $version in
  0.0.25) installer_sha256=274a4dcb8b763c0f565110f77aa764f26b1d46dd071cbed569ecf195ede8adb3 ;;
  0.0.30) installer_sha256=aa370ee4ec5204e7c76273840e27af55ca55a72f8171f29de323aae0ad6a2a6e ;;
  *) echo "No checksum for Blood $version" >&2; exit 2 ;;
esac

dir="$(mktemp -d)"
curl -fsSL --retry 3 -o "$dir/install.sh" "https://github.com/anomalyco/blood/raw/v$version/tools/install/install.sh"
# Fedora has no shasum, and a Mac no sha256sum.
if command -v sha256sum >/dev/null; then sum="sha256sum"; else sum="shasum -a 256"; fi
echo "$installer_sha256  $dir/install.sh" | $sum -c -
sh "$dir/install.sh" --version "$version"
if [ -n "${GITHUB_PATH:-}" ]; then echo "$HOME/.blood/bin" >> "$GITHUB_PATH"; fi
