#!/usr/bin/env bash
set -euo pipefail

# build_release.sh - cross-build static, standalone binaries for lightspeed
# Produces tar.gz packages for common OS/ARCH combinations. The resulting
# binaries are self-contained: they embed web/static assets and take flags
# at runtime to override defaults (port, upload-dir, etc).

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT_DIR/dist"
PKG_NAME="lightspeed"

# version info - can be provided via env vars or defaults
VERSION="${VERSION:-$(git describe --tags --dirty --always 2>/dev/null || echo dev)}"
COMMIT="${COMMIT:-$(git rev-parse --short HEAD 2>/dev/null || echo none)}"
BUILD_TIME="${BUILD_TIME:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"

# targets - add/remove as needed
TARGETS=(
  "linux amd64"
  "linux arm64"
  "darwin amd64"
  "darwin arm64"
  "windows amd64"
)

# support host-only build: pass argument 'host' or set HOST_ONLY=1 in env
if [ "${1-}" = "host" ] || [ "${HOST_ONLY-0}" = "1" ]; then
  HOST_GOOS=$(go env GOOS)
  HOST_GOARCH=$(go env GOARCH)
  echo "Host-only mode: building for $HOST_GOOS/$HOST_GOARCH"
  TARGETS=("$HOST_GOOS $HOST_GOARCH")
fi

# ensure output dir
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

# build flags - static link where possible. GOOS=linux + CGO_ENABLED=0 for pure Go; sqlite requires cgo, so we must enable cgo for the sqlite driver.
# For sqlite (github.com/mattn/go-sqlite3) we need CGO_ENABLED=1 and a C compiler. We'll build with cgo enabled and static linking where possible.

# ldflags to embed version information
LDFLAGS="-X 'main.Version=${VERSION}' -X 'main.Commit=${COMMIT}' -X 'main.BuildTime=${BUILD_TIME}'"

echo "Building version=${VERSION} commit=${COMMIT} time=${BUILD_TIME}"

for t in "${TARGETS[@]}"; do
  read -r GOOS GOARCH <<< "$t"
  echo "- target: $GOOS/$GOARCH"

  BIN_NAME="$PKG_NAME"
  if [ "$GOOS" = "windows" ]; then
    BIN_NAME+=".exe"
  fi

  OUT_PATH="$OUT_DIR/${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}"
  mkdir -p "$OUT_PATH"
  # Stage web/static into assets/static so go:embed picks it up.
  TMP_ASSETS_DIR="$ROOT_DIR/assets/static"
  ASSETS_BACKUP="$ROOT_DIR/assets/static.bak"
  CLEAN_ASSETS=0
  RESTORE_ASSETS=0
  # if web/static is missing index.html, try to populate it from web/static.testbak
  if [ -d "$ROOT_DIR/web/static" ]; then
    if [ ! -f "$ROOT_DIR/web/static/index.html" ] && [ -d "$ROOT_DIR/web/static.testbak" ]; then
      echo "web/static missing index.html; copying from web/static.testbak"
      cp -r "$ROOT_DIR/web/static.testbak/." "$ROOT_DIR/web/static/"
    fi
  fi
  if [ -d "$ROOT_DIR/web/static" ]; then
    # if assets/static already exists, back it up and restore later
    if [ -d "$TMP_ASSETS_DIR" ]; then
      mv "$TMP_ASSETS_DIR" "$ASSETS_BACKUP"
      RESTORE_ASSETS=1
    fi
    mkdir -p "$(dirname "$TMP_ASSETS_DIR")"
    cp -r "$ROOT_DIR/web/static" "$TMP_ASSETS_DIR"
    CLEAN_ASSETS=1
  fi

  # for sqlite we need CGO and a C compiler. Attempt build; if it fails, warn and continue.
  # prefer explicit cross compilers when available
  CC_BIN=""
  if [ "$GOARCH" = "arm64" ] || [ "$GOARCH" = "aarch64" ]; then
    CC_BIN=$(which aarch64-linux-gnu-gcc || true)
  elif [ "$GOOS" = "windows" ]; then
    CC_BIN=$(which x86_64-w64-mingw32-gcc || which x86_64-w64-mingw32-gcc-posix || true)
  fi
  if [ -z "$CC_BIN" ]; then
    CC_BIN=$(which gcc || which cc || true)
  fi
  echo "    using CC=$CC_BIN"
  # run build from repository root to ensure relative paths resolve (don't depend on caller cwd)
  if ! (cd "$ROOT_DIR" && GOOS="$GOOS" GOARCH="$GOARCH" CGO_ENABLED=1 CC="$CC_BIN" go build -v -ldflags "$LDFLAGS" -o "$OUT_PATH/$BIN_NAME" ./cmd); then
    echo "  build failed for $GOOS/$GOARCH - skipping (you may need cross-compiler or CGO support)"
    rm -rf "$OUT_PATH"
    # cleanup staging
    if [ "$CLEAN_ASSETS" -eq 1 ]; then
      rm -rf "$TMP_ASSETS_DIR"
    fi
    if [ "$RESTORE_ASSETS" -eq 1 ]; then
      mv "$ASSETS_BACKUP" "$TMP_ASSETS_DIR"
    fi
    continue
  fi

  # include default config.json if present
  if [ -f "$ROOT_DIR/config.json" ]; then
    cp "$ROOT_DIR/config.json" "$OUT_PATH/"
  fi

  # include embedded web/static as a convenience (not necessary because assets are embedded), but include a README
  cat > "$OUT_PATH/README.txt" <<EOF
$PKG_NAME $VERSION

Usage:
  ./$(basename "$BIN_NAME") --port 8080 --upload-dir /path/to/uploads

The binary embeds web/static; you may override static files with --static-dir or environment LIGHTSPEED_STATIC_DIR.

EOF

  # package
  (cd "$OUT_DIR" && tar -czf "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.tar.gz" "${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}")

  echo "  -> $OUT_PATH/$BIN_NAME"
  echo "  -> archived: $OUT_DIR/${PKG_NAME}-${VERSION}-${GOOS}-${GOARCH}.tar.gz"

  if [ "$CLEAN_ASSETS" -eq 1 ]; then
    rm -rf "$TMP_ASSETS_DIR"
  fi
  if [ "$RESTORE_ASSETS" -eq 1 ]; then
    mv "$ASSETS_BACKUP" "$TMP_ASSETS_DIR"
  fi

done

echo "All builds are in: $OUT_DIR"
