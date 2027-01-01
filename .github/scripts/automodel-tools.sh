#!/bin/bash
# What Fedora needs to build Automodel for Linux, to prepare it for Windows and to pack both.
set -euo pipefail
dnf -y -q install --setopt=install_weak_deps=False \
    bash binutils clang curl diffutils findutils gawk git gzip lld llvm mingw64-crt mingw64-headers ImageMagick nodejs npm patch \
    p7zip p7zip-plugins procps-ng python3 tar unzip util-linux which xz zstd libseccomp
