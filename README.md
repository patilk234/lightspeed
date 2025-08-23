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

