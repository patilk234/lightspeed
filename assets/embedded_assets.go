package assets

import "embed"

// embeddedAssets provides access to the web/static files. The files must be
// located under the assets package directory at build time (we copy them in
// the release script when needed).
//go:embed static/**
var EmbeddedFS embed.FS
