package internal

import (
	"database/sql"
	_ "github.com/mattn/go-sqlite3"
	"golang.org/x/crypto/bcrypt"
	"os"
	"path/filepath"
)

type AuthService struct {
	DB *sql.DB
}

type User struct {
	ID       int    `json:"id"`
	Username string `json:"username"`
}

type Audit struct {
	ID     int    `json:"id"`
	TS     string `json:"ts"`
	User   string `json:"user,omitempty"`
	Action string `json:"action"`
	Detail string `json:"detail,omitempty"`
}

func NewAuthService(dbPath string) (*AuthService, error) {
	// Ensure parent directory exists (sqlite will create the file but
	// requires the containing directory to exist). If dbPath is just a
	// filename ("lightspeed.db") Dir returns "." which we skip.
	parent := filepath.Dir(dbPath)
	if parent != "." && parent != "" {
		if err := os.MkdirAll(parent, 0755); err != nil {
			return nil, err
		}
	}

	// If parent is current directory ("."), ensure the file exists so sqlite can open it.
	// This handles cases where the process cwd is writable but the sqlite driver reports
	// "unable to open database file" when the file doesn't yet exist.
	if parent == "." || parent == "" {
		if dbPath != "" && dbPath != ":memory:" {
			if _, err := os.Stat(dbPath); os.IsNotExist(err) {
				f, err := os.OpenFile(dbPath, os.O_RDWR|os.O_CREATE, 0644)
				if err != nil {
					return nil, err
				}
				f.Close()
			}
		}
	}

	db, err := sql.Open("sqlite3", dbPath)
	if err != nil {
		return nil, err
	}
	// Create users table if not exists
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		username TEXT UNIQUE,
		password TEXT
	)`)
	if err != nil {
		return nil, err
	}
	// Create audits table
	_, err = db.Exec(`CREATE TABLE IF NOT EXISTS audits (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ts DATETIME DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
		user TEXT,
		action TEXT,
		detail TEXT
	)`)
	if err != nil {
		return nil, err
	}
	return &AuthService{DB: db}, nil
}

// LogAudit inserts an audit entry. user may be empty for system events.
func (a *AuthService) LogAudit(user, action, detail string) error {
	_, err := a.DB.Exec("INSERT INTO audits (user, action, detail) VALUES (?, ?, ?)", user, action, detail)
	return err
}

// DeleteUser removes a user by username.
func (a *AuthService) DeleteUser(username string) error {
	_, err := a.DB.Exec("DELETE FROM users WHERE username = ?", username)
	return err
}

// ListAudits returns audits with pagination and optional filters.
func (a *AuthService) ListAudits(limit, offset int, userFilter, actionFilter string) ([]Audit, error) {
	if limit <= 0 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}
	// Build query with optional WHERE clauses
	query := "SELECT id, ts, user, action, detail FROM audits"
	args := []interface{}{}
	where := ""
	if userFilter != "" {
		where += "user = ?"
		args = append(args, userFilter)
	}
	if actionFilter != "" {
		if where != "" {
			where += " AND "
		}
		where += "action = ?"
		args = append(args, actionFilter)
	}
	if where != "" {
		query += " WHERE " + where
	}
	query += " ORDER BY id DESC LIMIT ? OFFSET ?"
	args = append(args, limit, offset)

	rows, err := a.DB.Query(query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Audit
	for rows.Next() {
		var it Audit
		if err := rows.Scan(&it.ID, &it.TS, &it.User, &it.Action, &it.Detail); err != nil {
			return nil, err
		}
		out = append(out, it)
	}
	return out, nil
}

func (a *AuthService) CreateUser(username, password string) error {
	// hash password before storing
	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	_, err = a.DB.Exec("INSERT INTO users (username, password) VALUES (?, ?)", username, string(hashed))
	return err
}

// ListUsers returns users whose username matches q (substring). If q is empty returns all users.
func (a *AuthService) ListUsers(q string) ([]User, error) {
	pattern := "%"
	if q != "" {
		pattern = "%" + q + "%"
	}
	rows, err := a.DB.Query("SELECT id, username FROM users WHERE username LIKE ? ORDER BY id DESC", pattern)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []User
	for rows.Next() {
		var u User
		if err := rows.Scan(&u.ID, &u.Username); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, nil
}

func (a *AuthService) Authenticate(username, password string) bool {
	row := a.DB.QueryRow("SELECT password FROM users WHERE username = ?", username)
	var dbPassword string
	if err := row.Scan(&dbPassword); err != nil {
		return false
	}
	// try bcrypt compare first
	if err := bcrypt.CompareHashAndPassword([]byte(dbPassword), []byte(password)); err == nil {
		return true
	}
	// fallback for legacy plain-text passwords
	return dbPassword == password
}
