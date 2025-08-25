#!/usr/bin/env bash
set -euo pipefail

# docker_cross_build.sh - use dockcross images to produce cross-compiled
# binaries for targets that require CGO (sqlite). This script will:
#  - support linux/arm64 and windows/amd64 via official dockcross images
#  - copy web/static into assets/static for go:embed
#  - produce archives in dist/
#
# Usage:
#  ./scripts/docker_cross_build.sh [linux/arm64 windows/amd64]
#  or pass no args to build both targets
#
# Notes:
#  - macOS (darwin) builds are not supported on Linux via Docker without
#    a macOS SDK and osxcross; see notes in this script.
#  - Requires Docker installed and running.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist"
PKG_NAME="lightspeed"

VERSION="${VERSION:-$(git describe --tags --dirty --always 2>/dev/null || echo dev)}"
COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo none)}"
BUILD_TIME="${BUILD_TIME:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
LDFLAGS="-X 'main.Version=${VERSION}' -X 'main.Commit=${COMMIT}' -X 'main.BuildTime=${BUILD_TIME}'"

# default targets
REQUESTED=("linux/arm64" "windows/amd64")
if [ "$#" -gt 0 ]; then
  REQUESTED=("$@")
fi

declare -A IMAGE_MAP
IMAGE_MAP["linux/arm64"]="dockcross/linux-arm64"
IMAGE_MAP["windows/amd64"]="dockcross/windows-x64"

# helpers
ensure_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "docker is required but not found in PATH" >&2
    exit 1
  fi
}

fetch_wrapper() {
  local image="$1"
  local wrapper="$2"
  if [ ! -x "$ROOT_DIR/scripts/$wrapper" ]; then
    echo "Pulling dockcross image $image and generating wrapper $wrapper"
    docker run --rm "$image" > "$ROOT_DIR/scripts/$wrapper"
    chmod +x "$ROOT_DIR/scripts/$wrapper"
  fi
}

# prepare assets for go:embed
prepare_assets() {
  local tmp_assets="$ROOT_DIR/assets/static"
  if [ -d "$ROOT_DIR/web/static" ] && [ ! -d "$tmp_assets" ]; then
    mkdir -p "$(dirname "$tmp_assets")"
    cp -r "$ROOT_DIR/web/static" "$tmp_assets"
    echo "copied web/static -> assets/static for embed"
    return 0
  fi
  return 1
}

cleanup_assets() {
  local tmp_assets="$ROOT_DIR/assets/static"
  if [ -d "$tmp_assets" ]; then
    rm -rf "$tmp_assets"
    echo "cleaned temporary assets/static"
  fi
}

ensure_docker
mkdir -p "$OUT_DIR"

for tgt in "${REQUESTED[@]}"; do
  echo "\n=== target: $tgt ==="
  if [ "${IMAGE_MAP[$tgt]+_}" = "" ]; then
    if [[ "$tgt" == darwin/* ]]; then
      echo "darwin builds are not supported via this script. To build for macOS you need a macOS toolchain (osxcross + macOS SDK) or run on macOS." >&2
      continue
    fi
    echo "No docker image mapping for target $tgt, skipping" >&2
    continue
  fi

  img=${IMAGE_MAP[$tgt]}
  # wrapper script name
  safeimg=$(echo "$img" | tr '/:' '-')
  wrapper="dockcross-$safeimg"

  fetch_wrapper "$img" "$wrapper"

  # prepare embed assets (copy web/static -> assets/static) if needed
  copied=0
  if prepare_assets; then
    copied=1
  fi

  GOOS=${tgt%%/*}
  GOARCH=${tgt##*/}
  BIN_NAME="$PKG_NAME"
  if [ "$GOOS" = "windows" ]; then
    BIN_NAME+=".exe"
  fi

  OUT_PATH="$OUT_DIR/${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}"
  mkdir -p "$OUT_PATH"

  echo "building inside $img (GOOS=$GOOS GOARCH=$GOARCH)"

  # pick CC based on target (dockcross images provide cross-toolchains)
  case "$tgt" in
    linux/arm64)
      CC_CMD="aarch64-linux-gnu-gcc"
      ;;
    windows/amd64)
      CC_CMD="x86_64-w64-mingw32-gcc"
      ;;
    *)
      CC_CMD="gcc"
      ;;
  esac

  # run the docker wrapper to build
  # mount the repository (wrapper expects to run in /work)
  echo "Running wrapper: scripts/$wrapper"
  # Use a shell command that creates the output directory, runs go build, and copies the binary out
  cmd="export GOOS=$GOOS GOARCH=$GOARCH CGO_ENABLED=1 CC=$CC_CMD; cd /work; mkdir -p /work/dist_build; go build -v -ldflags \"$LDFLAGS\" -o /work/dist_build/$BIN_NAME ./cmd"
  set +e
  if ! "$ROOT_DIR/scripts/$wrapper" bash -lc "$cmd"; then
    rc=$?
    echo "build failed inside $img for $tgt (exit $rc)" >&2
    set -e
    # cleanup any copied assets
    if [ $copied -eq 1 ]; then
      cleanup_assets
    fi
    continue
  fi
  set -e

  # move binary to OUT_PATH
  mv "$ROOT_DIR/dist_build/$BIN_NAME" "$OUT_PATH/"
  # remove temporary dist_build if present
  rm -rf "$ROOT_DIR/dist_build"

  # include config and README
  if [ -f "$ROOT_DIR/config.json" ]; then
    cp "$ROOT_DIR/config.json" "$OUT_PATH/"
  fi
  cat > "$OUT_PATH/README.txt" <<EOF
$PKG_NAME $VERSION

Usage:
  ./$(basename "$BIN_NAME") --port 8080 --upload-dir /path/to/uploads

The binary embeds web/static; you may override static files with --static-dir or environment LIGHTSPEED_STATIC_DIR.

EOF

  # package (zip for windows, tar.gz otherwise)
  pushd "$OUT_DIR" >/dev/null
  if [ "$GOOS" = "windows" ]; then
    zip -r "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.zip" "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}" >/dev/null
    echo "packaged: ${OUT_DIR}/${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.zip"
  else
    tar -czf "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.tar.gz" "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}"
    echo "packaged: ${OUT_DIR}/${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.tar.gz"
  fi
  popd >/dev/null

  # cleanup copied assets
  if [ $copied -eq 1 ]; then
    cleanup_assets
  fi

done

echo "\nAll done. Artifacts in $OUT_DIR"
