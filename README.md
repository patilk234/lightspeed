# Lightspeed

A Go web server with a TypeScript web UI for quick file drops and downloads.

## Project Structure
- `cmd/` - Go server entry point
- `internal/`, `pkg/` - Go internal and package code
- `web/static/` - Static files served by Go
- `webui/` - TypeScript frontend
- `tests/` - Go tests
- `webui/tests/` - TypeScript tests

## Prerequisites
- Go (>=1.20)
- Node.js & npm (>=18)

## Setup & Start

### 1. Install dependencies for UI
```bash
cd webui
npm install
```

### 2. Build TypeScript UI
```bash
# build (recommended) or run webpack directly for development output
npm run build
# or to build the bundle with progress and color output:
npx webpack --color --progress
```

### 3. Start Go server
```bash
cd ..
go run cmd/main.go
```

Visit [http://localhost:8080](http://localhost:8080) in your browser.

## Running Tests

### Go tests
```bash
cd tests
# Make sure the server is running before this test
# Or use 'go test' for package tests
# For main_test.go:
go run main_test.go
```

### TypeScript tests
```bash
cd webui
npm test
```

## Notes
- The UI is served from `web/static/index.html`.
- Update Go and TypeScript code in their respective folders.
- For advanced features, add code in `internal/`, `pkg/`, and extend the UI in `webui/src/`.

## Features
- Audit logs with pagination and filtering are available under Settings → Audit logs in the UI.

## Docker

Build and run with Docker:

```bash
# build image
docker build -t lightspeed .

# run container mapping port 8080
docker run --rm -p 8080:8080 -v $(pwd)/lightspeed.db:/data/lightspeed.db lightspeed
```

Or use docker-compose:

```bash
docker compose up --build
```

The SQLite database is persisted to `lightspeed.db` in the project root via a volume.

## Version & releases

- The HTTP API exposes runtime version info at `GET /api/settings` which returns JSON with `version`, `commit`, `build_time`, and `upload_dir`.
- Releases are produced by tagging the repo (e.g. `git tag -a v1.2.3 -m "Release v1.2.3" && git push origin v1.2.3`).
- A GitHub Actions workflow (`.github/workflows/release.yml`) builds binaries, creates a GitHub Release, uploads artifacts and pushes Docker images when a `vMAJOR.MINOR.PATCH` tag is pushed.

## Building standalone binaries (release)

This project provides scripts to build self-contained binaries that embed the web UI. The binary still needs writable storage for the SQLite DB and uploads directory (it will create them on first run).

1) Host-only (fast, builds for your current OS/ARCH):
```bash
# builds for the host platform only
./scripts/build_release.sh host
```

2) Install cross-compilers locally (Debian/Ubuntu) to enable cross-building for ARM/Linux and Windows (mingw):
```bash
# run as root
sudo ./scripts/install_cross_compilers.sh

# then run the release build (will pick cross compilers if available)
./scripts/build_release.sh
```

3) Docker-based cross-build (no sudo to install toolchains; requires Docker):
```bash
# builds linux/arm64 and windows/amd64 via dockcross images
./scripts/docker_cross_build.sh linux/arm64 windows/amd64
```

Artifacts are placed in `dist/` and packaged (tar.gz for unix, zip for windows). Each archive contains a small `README.txt` with usage examples.

Runtime flags

The built binary accepts CLI args to override defaults:
- `--port` (default 8080)
- `--upload-dir` (path to store uploads)
- `--static-dir` (serve static files from disk instead of embedded)
- `--db` (sqlite DB path)
- `--config` (path to config.json)

Example:
```bash
# run with custom upload dir and port
./lightspeed --port 9090 --upload-dir /var/lib/lightspeed/uploads --db ./lightspeed.db
```

Notes
- Building macOS (darwin) binaries from Linux is not supported by these scripts — use a macOS runner or osxcross with a macOS SDK.
- Because sqlite uses cgo, cross-compiles require a working cross C toolchain; use the installer script or Docker approach above.

Database behaviour & startup logging
-----------------------------------

- Default DB path: if you don't pass `--db`, the server uses `./lightspeed.db` (the current working directory) and will create the file if it does not exist.
- If the process cannot create the DB file in the current directory due to permissions, start the binary with `--db /path/to/writable/lightspeed.db` or run it from a writable directory.
- At startup the server logs absolute paths for the DB and the uploads directory. This makes it easy to verify which DB file is in use.
- For debugging embedded UI files you can set `LIGHTSPEED_DEBUG_EMBED=1` before starting the binary; when set the server will log the embedded static filenames at startup.



