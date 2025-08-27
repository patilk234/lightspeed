package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	fst "io/fs"
	"lightspeed/internal"
	"lightspeed/assets"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

var auth *internal.AuthService
var uploadDir string
// Version info - populated at build time via -ldflags
var Version = "dev"
var Commit = "none"
var BuildTime = ""

// use embedded assets from module root
var embeddedStatic = assets.EmbeddedFS

type Config struct {
	UploadDir string `json:"upload_dir"`
}

func main() {
	// command-line flags to override defaults at runtime
	port := flag.String("port", "8080", "listen port")
	uploadFlag := flag.String("upload-dir", "", "upload directory")
	staticFlag := flag.String("static-dir", "", "static files directory")
	dbFlag := flag.String("db", "./lightspeed.db", "sqlite db path")
	cfgFlag := flag.String("config", "", "config.json path (overrides embedded/default)")
	flag.Parse()

	exePath, _ := os.Executable()
	exeDir := filepath.Dir(exePath)

	// use db path from flag (or default to ./lightspeed.db)
	dbPath := *dbFlag
	var err error
	auth, err = internal.NewAuthService(dbPath)
	if err != nil {
		log.Fatalf("DB error: %v", err)
	}
	// Create default admin user if not exists
	if err := auth.CreateUser("admin", "admin123"); err != nil {
		// ignore unique constraint errors
		log.Printf("CreateUser: %v", err)
	}
	// load config (prefer explicit flag, then executable dir, then working dir)
	cfg := Config{UploadDir: "/data/uploads"}
	cfgPaths := []string{}
	if *cfgFlag != "" {
		cfgPaths = append(cfgPaths, *cfgFlag)
	}
	cfgPaths = append(cfgPaths, filepath.Join(exeDir, "config.json"), "./config.json")
	for _, p := range cfgPaths {
		if _, err := os.Stat(p); err == nil {
			b, err := os.ReadFile(p)
			if err == nil {
				_ = json.Unmarshal(b, &cfg)
			}
			break
		}
	}
	// allow environment to override config file (useful for docker-compose)
	if v := os.Getenv("LIGHTSPEED_UPLOAD_DIR"); v != "" {
		cfg.UploadDir = v
	}
	// flag overrides environment/config
	if *uploadFlag != "" {
		cfg.UploadDir = *uploadFlag
	}
	uploadDir = cfg.UploadDir
	if uploadDir == "" {
		uploadDir = "/data/uploads"
	}
	if err := os.MkdirAll(uploadDir, 0755); err != nil {
		log.Printf("failed to create upload dir %s: %v", uploadDir, err)
		// fallback to a relative uploads directory in the project
		fallback := "./uploads"
		if err2 := os.MkdirAll(fallback, 0755); err2 == nil {
			uploadDir = fallback
			log.Printf("falling back to uploadDir=%s", uploadDir)
		} else {
			// final fallback to system temp dir
			uploadDir = os.TempDir()
			log.Printf("falling back to system temp dir uploadDir=%s", uploadDir)
		}
	} else {
		// created or already exists
		log.Printf("using uploadDir=%s", uploadDir)
	}
	// Serve static files: preference order - flag, env, exe dir, project path, embedded
	staticDir := ""
	if *staticFlag != "" {
		staticDir = *staticFlag
	} else if envDir := os.Getenv("LIGHTSPEED_STATIC_DIR"); envDir != "" {
		staticDir = envDir
	} else {
		// prefer static next to the executable (useful when running from installed location)
		preferred := filepath.Join(exeDir, "web", "static")
		if _, err := os.Stat(preferred); err == nil {
			staticDir = preferred
		} else {
			// fallback to project path
			staticDir = "./web/static"
		}
	}

	// choose static handler: allow forcing embedded assets via environment,
	// otherwise prefer on-disk directory if it contains index.html and fall
	// back to embedded FS. This avoids serving an empty on-disk directory
	// (which would return 404) when a placeholder dir exists next to the
	// executable.
	preferEmbedded := os.Getenv("LIGHTSPEED_PREFER_EMBED") == "1"
	if preferEmbedded {
		log.Printf("LIGHTSPEED_PREFER_EMBED=1 set; preferring embedded assets")
	}
	var staticHandler http.Handler
	if !preferEmbedded {
		if fi, err := os.Stat(staticDir); err == nil && fi.IsDir() {
			// check for index.html inside the static dir; if missing, use embedded
			indexPath := filepath.Join(staticDir, "index.html")
			if _, err := os.Stat(indexPath); err == nil {
				log.Printf("serving static files from disk: %s", staticDir)
				staticHandler = http.StripPrefix("/static/", http.FileServer(http.Dir(staticDir)))
			} else {
				log.Printf("static dir %s exists but index.html missing, falling back to embedded assets", staticDir)
				// attempt to serve embedded static files
				if sub, err := fst.Sub(embeddedStatic, "static"); err == nil {
					if os.Getenv("LIGHTSPEED_DEBUG_EMBED") == "1" {
						log.Printf("embedded static files:")
						if ents, err := fst.ReadDir(sub, "."); err == nil {
							for _, e := range ents {
								log.Printf(" - %s", e.Name())
							}
						} else {
							log.Printf(" - readdir error: %v", err)
						}
					}
					staticHandler = http.StripPrefix("/static/", http.FileServer(http.FS(sub)))
				} else {
					staticHandler = http.NotFoundHandler()
				}
			}
		}
	}
	// If staticHandler wasn't set by disk path above (either preferEmbedded was
	// true or disk path didn't yield a handler), try embedded.
	if staticHandler == nil {
		if sub, err := fst.Sub(embeddedStatic, "static"); err == nil {
			log.Printf("serving embedded static files")
			if os.Getenv("LIGHTSPEED_DEBUG_EMBED") == "1" {
				log.Printf("embedded static files:")
				if ents, err := fst.ReadDir(sub, "."); err == nil {
					for _, e := range ents {
						log.Printf(" - %s", e.Name())
					}
				} else {
					log.Printf(" - readdir error: %v", err)
				}
			}
			staticHandler = http.StripPrefix("/static/", http.FileServer(http.FS(sub)))
		} else {
			staticHandler = http.NotFoundHandler()
		}
	}
	http.Handle("/static/", staticHandler)
	http.HandleFunc("/api/login", loginHandler)
	http.HandleFunc("/api/users", usersHandler)
	http.HandleFunc("/api/audit", auditHandler)
	http.HandleFunc("/api/upload", uploadHandler)
	http.HandleFunc("/api/upload/status", uploadStatusHandler)
	http.HandleFunc("/api/upload/abort", uploadAbortHandler)
	http.HandleFunc("/api/uploads", uploadsHandler)
	http.HandleFunc("/api/uploads/info", uploadInfoHandler)
	http.HandleFunc("/api/uploads/download", uploadDownloadHandler)
	http.HandleFunc("/api/settings", settingsHandler)
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		indexPath := filepath.Join(staticDir, "index.html")
		if _, err := os.Stat(indexPath); os.IsNotExist(err) {
			// try embedded index
			if sub, err := fst.Sub(embeddedStatic, "static"); err == nil {
				if data, err := fst.ReadFile(sub, "index.html"); err == nil {
					w.Header().Set("Content-Type", "text/html; charset=utf-8")
					w.Write(data)
					return
				}
			}
			http.NotFound(w, r)
			return
		}
		http.ServeFile(w, r, indexPath)
	})
	// wrap default mux with logging middleware
	loggedMux := loggingMiddleware(http.DefaultServeMux)

	// log staticDir contents for debugging 404 issues
	if fi, err := os.Stat(staticDir); err == nil && fi.IsDir() {
		log.Printf("staticDir=%s exists", staticDir)
		files, _ := os.ReadDir(staticDir)
		for _, f := range files {
			log.Printf(" - %s", f.Name())
		}
	} else {
		log.Printf("staticDir=%s not found: %v", staticDir, err)
	}

	// print absolute paths for db and upload dir to aid debugging
	dbAbs := dbPath
	if p, err := filepath.Abs(dbPath); err == nil {
		dbAbs = p
	}
	uploadAbs := uploadDir
	if p, err := filepath.Abs(uploadDir); err == nil {
		uploadAbs = p
	}
	log.Printf("Server started at :%s; db=%s; upload_dir=%s", *port, dbAbs, uploadAbs)
	log.Fatal(http.ListenAndServe(":"+*port, loggedMux))
}

// stripTimestamp returns original filename if storedName has timestamp prefix: YYYYMMDD_HHMMSS_<orig>
func stripTimestamp(stored string) string {
	if len(stored) > 16 {
		// basic check: digits at positions
		// expect format 20060102_150405_
		p := stored
		if len(p) > 15 && p[8] == '_' && p[15] == '_' {
			// further ensure digits
			ok := true
			for i := 0; i < 8; i++ {
				if p[i] < '0' || p[i] > '9' { ok = false; break }
			}
			for i := 9; i < 15 && ok; i++ {
				if p[i] < '0' || p[i] > '9' { ok = false; break }
			}
			if ok {
				return p[16:]
			}
		}
	}
	return stored
}

// safeBase ensures filename is a base name without path separators
func safeBase(name string) string {
	return filepath.Base(name)
}

func uploadsHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		// optional pagination & filtering: ?limit=&offset=&q=
		limit := 100
		if l := r.URL.Query().Get("limit"); l != "" {
			if n, err := strconv.Atoi(l); err == nil {
				limit = n
			}
		}
		offset := 0
		if o := r.URL.Query().Get("offset"); o != "" {
			if n, err := strconv.Atoi(o); err == nil {
				offset = n
			}
		}
		q := r.URL.Query().Get("q")

		// gather all files and optionally filter by query against the original name
		files, err := os.ReadDir(uploadDir)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		type entry struct {
			Stored string `json:"stored"`
			Name   string `json:"name"`
			Size   int64  `json:"size"`
			TS     string `json:"ts"`
			Ext    string `json:"ext"`
		}
		var all []entry
		for _, fi := range files {
			if fi.IsDir() { continue }
			info, err := fi.Info()
			if err != nil { continue }
			stored := fi.Name()
			name := stripTimestamp(stored)
			ext := filepath.Ext(name)
			all = append(all, entry{Stored: stored, Name: name, Size: info.Size(), TS: info.ModTime().Format(time.RFC3339), Ext: ext})
		}
		// filter by query (case-insensitive substring match on the displayed name)
		var filtered []entry
		if q == "" {
			filtered = all
		} else {
			qc := strings.ToLower(q)
			for _, e := range all {
				if strings.Contains(strings.ToLower(e.Name), qc) {
					filtered = append(filtered, e)
				}
			}
		}
		total := len(filtered)
		// apply pagination
		start := offset
		if start < 0 { start = 0 }
		if start > total { start = total }
		end := start + limit
		if end > total { end = total }
		page := filtered[start:end]

		resp := map[string]interface{}{"total": total, "entries": page}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(resp)
		return
	case http.MethodDelete:
		// delete file by ?name= (stored filename)
		name := r.URL.Query().Get("name")
		if name == "" {
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":"name required"}`))
			return
		}
		name = safeBase(name)
		p := filepath.Join(uploadDir, name)
		if err := os.Remove(p); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		actor := r.Header.Get("X-Actor")
		if actor == "" { actor = "system" }
		_ = auth.LogAudit(actor, "file_deleted", name)
		w.WriteHeader(http.StatusNoContent)
		return
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func uploadInfoHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	name := r.URL.Query().Get("name")
	if name == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	name = safeBase(name)
	p := filepath.Join(uploadDir, name)
	info, err := os.Stat(p)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	res := map[string]interface{}{
		"stored": name,
		"name": stripTimestamp(name),
		"size": info.Size(),
		"mod": info.ModTime().Format(time.RFC3339),
		"ext": filepath.Ext(stripTimestamp(name)),
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}

func uploadDownloadHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	name := r.URL.Query().Get("name")
	if name == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	name = safeBase(name)
	p := filepath.Join(uploadDir, name)
	// open file
	f, err := os.Open(p)
	if err != nil {
		w.WriteHeader(http.StatusNotFound)
		return
	}
	defer f.Close()
	// set headers
	orig := stripTimestamp(name)
	w.Header().Set("Content-Disposition", "attachment; filename=\""+orig+"\"")
	w.Header().Set("Content-Type", "application/octet-stream")
	// log download audit
	actor := r.Header.Get("X-Actor")
	if actor == "" { actor = "system" }
	_ = auth.LogAudit(actor, "file_download", name)
	http.ServeContent(w, r, orig, time.Time{}, f)
}

func usersHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		q := r.URL.Query().Get("q")
		users, err := auth.ListUsers(q)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(users)
		return
	case http.MethodPost:
		var u struct {
			Username string `json:"username"`
			Password string `json:"password"`
		}
		if err := json.NewDecoder(r.Body).Decode(&u); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if err := auth.CreateUser(u.Username, u.Password); err != nil {
			w.WriteHeader(http.StatusConflict)
			w.Write([]byte(`{"error":"` + err.Error() + `"}`))
			return
		}
		actor := r.Header.Get("X-Actor")
		if actor == "" {
			actor = "system"
		}
		// log audit for created user
		if err := auth.LogAudit(actor, "user_created", u.Username); err != nil {
			log.Printf("audit log error: %v", err)
		}
		w.WriteHeader(http.StatusCreated)
		return
	case http.MethodDelete:
		// delete user by ?username= param
		username := r.URL.Query().Get("username")
		if username == "" {
			w.WriteHeader(http.StatusBadRequest)
			w.Write([]byte(`{"error":"username required"}`))
			return
		}
		if err := auth.DeleteUser(username); err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		actor := r.Header.Get("X-Actor")
		if actor == "" {
			actor = "system"
		}
		if err := auth.LogAudit(actor, "user_deleted", username); err != nil {
			log.Printf("audit log error: %v", err)
		}
		w.WriteHeader(http.StatusNoContent)
		return
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func loginHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var creds struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	if auth.Authenticate(creds.Username, creds.Password) {
		// successful login audit
		if err := auth.LogAudit(creds.Username, "login", ""); err != nil {
			log.Printf("audit log error: %v", err)
		}
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"success":true}`))
	} else {
		// failed login audit
		if err := auth.LogAudit(creds.Username, "login_failed", ""); err != nil {
			log.Printf("audit log error: %v", err)
		}
		w.WriteHeader(http.StatusUnauthorized)
		w.Write([]byte(`{"success":false, "error":"Invalid credentials"}`))
	}
}

func auditHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	// optional ?limit= & ?offset= & ?user= & ?action=
	limit := 100
	if l := r.URL.Query().Get("limit"); l != "" {
		if n, err := strconv.Atoi(l); err == nil {
			limit = n
		}
	}
	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if n, err := strconv.Atoi(o); err == nil {
			offset = n
		}
	}
	userFilter := r.URL.Query().Get("user")
	actionFilter := r.URL.Query().Get("action")
	entries, err := auth.ListAudits(limit, offset, userFilter, actionFilter)
	if err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(entries)
}

// uploadHandler and settingsHandler are simple stubs that log audit events. In a real app
// they'd perform the action and include richer details.
func uploadHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	actor := r.Header.Get("X-Actor")
	if actor == "" {
		actor = "system"
	}
	// Support chunked/resumable uploads. If header X-Upload-Id is present we'll treat the body
	// as a chunk (raw binary). Headers expected: X-Upload-Id, X-Chunk-Index, X-Chunk-Total, X-File-Name
	uploadID := r.Header.Get("X-Upload-Id")
	if uploadID != "" {
		// chunked upload
		idx := 0
		total := 1
		if v := r.Header.Get("X-Chunk-Index"); v != "" {
			if n, err := strconv.Atoi(v); err == nil { idx = n }
		}
		if v := r.Header.Get("X-Chunk-Total"); v != "" {
			if n, err := strconv.Atoi(v); err == nil { total = n }
		}
		origName := filepath.Base(r.Header.Get("X-File-Name"))
		if origName == "" {
			// fallback to query param
			origName = filepath.Base(r.URL.Query().Get("fileName"))
		}

		chunkDir := filepath.Join(uploadDir, "tmp_"+uploadID)
		if err := os.MkdirAll(chunkDir, 0755); err != nil {
			log.Printf("failed to create chunk dir: %v", err)
			http.Error(w, "failed to prepare upload", http.StatusInternalServerError)
			return
		}

		chunkPath := filepath.Join(chunkDir, fmt.Sprintf("%06d.chunk", idx))
		out, err := os.Create(chunkPath)
		if err != nil {
			log.Printf("failed to create chunk file: %v", err)
			http.Error(w, "failed to write chunk", http.StatusInternalServerError)
			return
		}
		defer out.Close()
		if _, err := io.Copy(out, r.Body); err != nil {
			log.Printf("failed to save chunk body: %v", err)
			http.Error(w, "failed to save chunk", http.StatusInternalServerError)
			return
		}

		// if this was the last chunk (or all chunks now present), assemble
		complete := true
		for i := 0; i < total; i++ {
			p := filepath.Join(chunkDir, fmt.Sprintf("%06d.chunk", i))
			if _, err := os.Stat(p); os.IsNotExist(err) { complete = false; break }
		}
		if complete {
			// assemble
			dstName := time.Now().Format("20060102_150405") + "_" + safeBase(origName)
			dstPath := filepath.Join(uploadDir, dstName)
			dout, err := os.Create(dstPath)
			if err != nil {
				log.Printf("failed to create assembled file: %v", err)
				http.Error(w, "failed to assemble file", http.StatusInternalServerError)
				return
			}
			defer dout.Close()
			for i := 0; i < total; i++ {
				p := filepath.Join(chunkDir, fmt.Sprintf("%06d.chunk", i))
				fi, err := os.Open(p)
				if err != nil { log.Printf("failed to open chunk %s: %v", p, err); continue }
				io.Copy(dout, fi)
				fi.Close()
			}
			// cleanup
			os.RemoveAll(chunkDir)
			if err := auth.LogAudit(actor, "upload", dstName); err != nil { log.Printf("audit log error: %v", err) }
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]string{"stored": dstName})
			return
		}
		// chunk accepted
		w.WriteHeader(http.StatusCreated)
		return
	}

	// legacy single-request upload (multipart)
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		http.Error(w, "failed to parse multipart form", http.StatusBadRequest)
		return
	}
	file, fh, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "file field is required", http.StatusBadRequest)
		return
	}
	defer file.Close()
	// sanitize filename and prefix timestamp
	fname := filepath.Base(fh.Filename)
	dstName := time.Now().Format("20060102_150405") + "_" + fname
	dstPath := filepath.Join(uploadDir, dstName)
	out, err := os.Create(dstPath)
	if err != nil {
		log.Printf("failed to create file: %v", err)
		http.Error(w, "failed to save file", http.StatusInternalServerError)
		return
	}
	defer out.Close()
	if _, err := io.Copy(out, file); err != nil {
		log.Printf("failed to write file: %v", err)
		http.Error(w, "failed to write file", http.StatusInternalServerError)
		return
	}
	if err := auth.LogAudit(actor, "upload", dstName); err != nil {
		log.Printf("audit log error: %v", err)
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"stored": dstName})
}

func uploadStatusHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	id := r.URL.Query().Get("upload_id")
	if id == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	chunkDir := filepath.Join(uploadDir, "tmp_"+id)
	res := map[string]interface{}{"upload_id": id, "received": []int{}, "complete": false}
	if fi, err := os.Stat(chunkDir); err == nil && fi.IsDir() {
		files, _ := os.ReadDir(chunkDir)
		var idxs []int
		for _, f := range files {
			if strings.HasSuffix(f.Name(), ".chunk") {
				name := f.Name()
				var i int
				fmt.Sscanf(name, "%06d.chunk", &i)
				idxs = append(idxs, i)
			}
		}
		res["received"] = idxs
		// If client provided a ?total= param, check completeness
		if t := r.URL.Query().Get("total"); t != "" {
			if tn, err := strconv.Atoi(t); err == nil {
				if len(idxs) >= tn {
					res["complete"] = true
				}
			}
		}
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}

func uploadAbortHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var payload struct{ UploadID string `json:"upload_id"` }
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil || payload.UploadID == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	chunkDir := filepath.Join(uploadDir, "tmp_"+payload.UploadID)
	if err := os.RemoveAll(chunkDir); err != nil {
		log.Printf("failed to remove chunk dir %s: %v", chunkDir, err)
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	actor := r.Header.Get("X-Actor")
	if actor == "" { actor = "system" }
	_ = auth.LogAudit(actor, "upload_aborted", payload.UploadID)
	w.WriteHeader(http.StatusNoContent)
}

func settingsHandler(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		// expose version and runtime info
		resp := map[string]string{
			"version":   Version,
			"commit":    Commit,
			"build_time": BuildTime,
			"upload_dir": uploadDir,
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(resp)
		return
	case http.MethodPost:
		actor := r.Header.Get("X-Actor")
		if actor == "" {
			actor = "system"
		}
		var payload map[string]interface{}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		detail := ""
		if k, ok := payload["key"].(string); ok {
			detail = k
		}
		if err := auth.LogAudit(actor, "settings_change", detail); err != nil {
			log.Printf("audit log error: %v", err)
		}
		w.WriteHeader(http.StatusOK)
		return
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
}

// loggingMiddleware logs incoming requests with method, path, duration and status.
func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		lrw := &loggingResponseWriter{ResponseWriter: w, status: 200}
		next.ServeHTTP(lrw, r)
		duration := time.Since(start)
		log.Printf("%s %s %d %s", r.Method, r.URL.Path, lrw.status, duration)
	})
}

type loggingResponseWriter struct {
	http.ResponseWriter
	status int
}

func (l *loggingResponseWriter) WriteHeader(statusCode int) {
	l.status = statusCode
	l.ResponseWriter.WriteHeader(statusCode)
}
