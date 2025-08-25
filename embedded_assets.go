package assets

import "embed"

// embeddedAssets provides access to the web/static files so builds from any
// package can serve embedded assets. The pattern is relative to the module
// root (this file lives at the module root).
//go:embed web/static/**
var EmbeddedFS embed.FS
