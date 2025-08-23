package main

import (
	"encoding/json"
	"lightspeed/internal"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

var auth *internal.AuthService

func main() {
	exePath, _ := os.Executable()
	exeDir := filepath.Dir(exePath)

	// use project-relative db if present, else the working dir
	dbPath := filepath.Join("./", "lightspeed.db")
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
	// Serve static files relative to the executable directory (works in container)
	staticDir := filepath.Join(exeDir, "web", "static")
	// if a static dir is provided via environment (used in container), prefer it
	if envDir := os.Getenv("LIGHTSPEED_STATIC_DIR"); envDir != "" {
		staticDir = envDir
	}
	if _, err := os.Stat(staticDir); os.IsNotExist(err) {
		// fallback to project path
		staticDir = "./web/static"
	}
	fs := http.FileServer(http.Dir(staticDir))
	http.Handle("/static/", http.StripPrefix("/static/", fs))
	http.HandleFunc("/api/login", loginHandler)
	http.HandleFunc("/api/users", usersHandler)
	http.HandleFunc("/api/audit", auditHandler)
	http.HandleFunc("/api/upload", uploadHandler)
	http.HandleFunc("/api/settings", settingsHandler)
	http.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		indexPath := filepath.Join(staticDir, "index.html")
		if _, err := os.Stat(indexPath); os.IsNotExist(err) {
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

	log.Printf("Server started at :8080; db=%s", dbPath)
	log.Fatal(http.ListenAndServe(":8080", loggedMux))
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
	// optionally parse details from body
	var payload map[string]interface{}
	_ = json.NewDecoder(r.Body).Decode(&payload)
	detail := ""
	if name, ok := payload["name"].(string); ok {
		detail = name
	}
	if err := auth.LogAudit(actor, "upload", detail); err != nil {
		log.Printf("audit log error: %v", err)
	}
	w.WriteHeader(http.StatusCreated)
}

func settingsHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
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
