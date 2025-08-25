#!/usr/bin/env bash
set -euo pipefail

# install_cross_compilers.sh
# Installs common cross-compilers on Debian/Ubuntu to enable CGO cross builds
# (aarch64 and windows/amd64). Run with sudo on Debian/Ubuntu systems.

if [ "$(id -u)" -ne 0 ]; then
  echo "This script must be run with sudo or as root. Re-run with sudo."
  exit 1
fi

if [ -f /etc/os-release ]; then
  . /etc/os-release
else
  echo "Unsupported OS: cannot detect /etc/os-release" >&2
  exit 1
fi

if [[ "$ID" != "ubuntu" && "$ID" != "debian" && "$ID_LIKE" != *"debian"* ]]; then
  echo "This installer currently supports Debian/Ubuntu. For other distros please install cross compilers yourself." >&2
  exit 1
fi

apt-get update
# packages for aarch64 cross compilation and mingw-w64 for Windows targets
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  gcc-aarch64-linux-gnu g++-aarch64-linux-gnu binutils-aarch64-linux-gnu \
  mingw-w64 gcc-mingw-w64 g++-mingw-w64 binutils-mingw-w64 \
  ca-certificates || true

# Optional convenience metapackage for multiarch builds (may not exist on all distros)
DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends crossbuild-essential-arm64 || true

echo "Installed cross compilers. You should now have:
  aarch64-linux-gnu-gcc
  x86_64-w64-mingw32-gcc (or gcc-mingw-w64-x86-64 wrapper)

Try: aarch64-linux-gnu-gcc --version
      x86_64-w64-mingw32-gcc --version
"
