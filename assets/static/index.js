"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
const react_1 = __importStar(require("react"));
const client_1 = require("react-dom/client");
// Minimal, modern styles (CSS-in-JS)
const styles = {
    root: { fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial', background: '#f6f8fa', minHeight: '100vh', padding: 24 },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    brand: { fontSize: 20, fontWeight: 700, color: '#0f172a' },
    card: { background: '#fff', borderRadius: 12, padding: 16, boxShadow: '0 6px 18px rgba(15,23,42,0.06)' },
    formRow: { display: 'flex', gap: 8, alignItems: 'center' },
    input: { padding: '10px 12px', borderRadius: 8, border: '1px solid #e6e9ef', minWidth: 200 },
    btnPrimary: { background: '#0ea5a4', color: '#fff', padding: '8px 12px', borderRadius: 8, border: 'none', cursor: 'pointer' },
    btnGhost: { background: 'transparent', color: '#0f172a', padding: '8px 12px', borderRadius: 8, border: '1px solid #e6e9ef', cursor: 'pointer' },
    userRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, border: '1px solid #f0f2f5', background: '#fff' },
    smallMuted: { color: '#6b7280', fontSize: 12 },
    checkbox: { width: 18, height: 18 }
};
const readCSRF = () => {
    const cookies = document.cookie.split(';');
    for (let c of cookies) {
        const [key, ...val] = c.trim().split('=');
        if (key === 'lightspeed_csrf')
            return decodeURIComponent(val.join('='));
    }
    return '';
};
const apiFetch = (input, init) => {
    const method = (init && init.method) ? init.method.toUpperCase() : 'GET';
    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    const headers = {};
    if (init && init.headers) {
        try {
            Object.assign(headers, init.headers);
        }
        catch (e) { }
    }
    if (isMutating)
        headers['X-CSRF-Token'] = readCSRF();
    const merged = Object.assign({}, init || {}, { headers, credentials: 'include' });
    return fetch(input, merged);
};
function Dashboard({ onLogout }) {
    const [selectedSetting, setSelectedSetting] = (0, react_1.useState)('users');
    const [users, setUsers] = (0, react_1.useState)([]);
    const [audits, setAudits] = (0, react_1.useState)([]);
    const [userQuery, setUserQuery] = (0, react_1.useState)('');
    const [selectedUserIds, setSelectedUserIds] = (0, react_1.useState)([]);
    const [message, setMessage] = (0, react_1.useState)(null);
    const fetchUsers = (query) => __awaiter(this, void 0, void 0, function* () {
        try {
            const q = typeof query !== 'undefined' ? query : (userQuery || '');
            const res = yield fetch('/api/users?q=' + encodeURIComponent(q), { credentials: 'include' });
            if (res.ok) {
                const data = yield res.json().catch(() => null);
                if (Array.isArray(data))
                    setUsers(data);
                else
                    setUsers([]);
            }
            else
                setUsers([]);
        }
        catch (e) {
            console.error('fetchUsers error', e);
            setUsers([]);
        }
    });
    const fetchAudits = () => __awaiter(this, void 0, void 0, function* () {
        try {
            const res = yield fetch('/api/audit', { credentials: 'include' });
            if (res.ok) {
                const data = yield res.json().catch(() => null);
                if (data && Array.isArray(data.items))
                    setAudits(data.items);
            }
        }
        catch (e) {
            console.error('fetchAudits error', e);
        }
    });
    (0, react_1.useEffect)(() => { fetchAudits(); }, []);
    const addUser = (username, password) => __awaiter(this, void 0, void 0, function* () {
        try {
            const res = yield apiFetch('/api/users', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
            if (res.status === 201) {
                setMessage('User created');
                fetchUsers('');
            }
            else {
                const txt = yield res.text();
                setMessage('Error: ' + txt);
            }
        }
        catch (e) {
            console.error(e);
            setMessage('Network error');
        }
    });
    const deleteUser = (id) => __awaiter(this, void 0, void 0, function* () {
        try {
            const res = yield apiFetch('/api/users/' + id, { method: 'DELETE' });
            if (res.ok || res.status === 204)
                fetchUsers('');
        }
        catch (e) {
            console.error('deleteUser error', e);
        }
    });
    return (react_1.default.createElement("div", { style: styles.root },
        react_1.default.createElement("div", { style: styles.header },
            react_1.default.createElement("div", { style: styles.brand }, "Lightspeed"),
            react_1.default.createElement("div", null,
                react_1.default.createElement("button", { style: styles.btnGhost, onClick: onLogout }, "Logout"))),
        react_1.default.createElement("div", { style: { display: 'grid', gap: 20 } },
            react_1.default.createElement("div", { style: styles.card },
                react_1.default.createElement("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 } },
                    react_1.default.createElement("h3", { style: { margin: 0 } }, "Settings"),
                    react_1.default.createElement("div", null,
                        react_1.default.createElement("button", { style: Object.assign(Object.assign({}, styles.btnGhost), { marginRight: 8 }), onClick: () => setSelectedSetting('users') }, "Users"),
                        react_1.default.createElement("button", { style: styles.btnGhost, onClick: () => setSelectedSetting('audit') }, "Audit"))),
                selectedSetting === 'users' && (react_1.default.createElement("div", null,
                    react_1.default.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 } },
                        react_1.default.createElement("input", { style: styles.input, placeholder: "Search users", value: userQuery, onChange: e => setUserQuery(e.target.value) }),
                        react_1.default.createElement("button", { style: styles.btnPrimary, onClick: () => fetchUsers() }, "Search"),
                        react_1.default.createElement("button", { style: styles.btnGhost, onClick: () => { setUserQuery(''); fetchUsers(''); } }, "Show all"),
                        react_1.default.createElement("div", { style: { flex: 1 } }),
                        react_1.default.createElement("button", { style: styles.btnPrimary, onClick: () => { const u = prompt('Username'); const p = prompt('Password'); if (u && p)
                                addUser(u, p); } }, "Add user")),
                    users.length === 0 ? (react_1.default.createElement("div", { style: styles.smallMuted }, "No users found.")) : (react_1.default.createElement("div", { style: { display: 'grid', gap: 8 } },
                        react_1.default.createElement("div", { style: { display: 'flex', justifyContent: 'flex-end', gap: 8 } },
                            react_1.default.createElement("button", { style: Object.assign(Object.assign({}, styles.btnPrimary), { background: '#ef4444' }), disabled: selectedUserIds.length === 0, onClick: () => {
                                    if (!confirm(`Delete ${selectedUserIds.length} selected user(s)?`))
                                        return;
                                    (() => __awaiter(this, void 0, void 0, function* () {
                                        for (const id of selectedUserIds)
                                            yield deleteUser(id);
                                        setSelectedUserIds([]);
                                        fetchUsers('');
                                    }))();
                                } }, "Delete Selected")),
                        users.map(u => (react_1.default.createElement("div", { key: u.id, style: styles.userRow },
                            react_1.default.createElement("div", { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                                react_1.default.createElement("input", { type: "checkbox", style: styles.checkbox, checked: selectedUserIds.includes(u.id), onChange: e => {
                                        if (e.target.checked)
                                            setSelectedUserIds(ids => [...ids, u.id]);
                                        else
                                            setSelectedUserIds(ids => ids.filter(id => id !== u.id));
                                    } }),
                                react_1.default.createElement("div", null,
                                    react_1.default.createElement("div", { style: { fontWeight: 600 } }, u.username),
                                    react_1.default.createElement("div", { style: styles.smallMuted },
                                        "ID: ",
                                        u.id))),
                            react_1.default.createElement("div", { style: { display: 'flex', gap: 8 } },
                                react_1.default.createElement("button", { style: styles.btnGhost, onClick: () => {
                                        const newName = prompt('New username', u.username);
                                        if (!newName)
                                            return;
                                        (() => __awaiter(this, void 0, void 0, function* () {
                                            try {
                                                const res = yield apiFetch('/api/users/' + u.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: newName }) });
                                                if (res.ok)
                                                    fetchUsers('');
                                                else
                                                    alert('Error: ' + (yield res.text()));
                                            }
                                            catch (e) {
                                                console.error(e);
                                            }
                                        }))();
                                    } }, "Edit"),
                                react_1.default.createElement("button", { style: Object.assign(Object.assign({}, styles.btnPrimary), { background: '#ef4444' }), onClick: () => { if (confirm('Delete this user?'))
                                        deleteUser(u.id); } }, "Delete"))))))))),
                selectedSetting === 'audit' && (react_1.default.createElement("div", null,
                    react_1.default.createElement("h4", null, "Audit logs"),
                    react_1.default.createElement("div", { style: styles.smallMuted }, "Recent activity by users and system"),
                    react_1.default.createElement("div", { style: { marginTop: 12 } }, audits.length === 0 ? react_1.default.createElement("div", { style: styles.smallMuted }, "No audits") : (react_1.default.createElement("div", { style: { display: 'grid', gap: 8 } }, audits.map(a => {
                        var _a, _b;
                        return (react_1.default.createElement("div", { key: a.id, style: { padding: 10, borderRadius: 8, background: '#fff' } },
                            react_1.default.createElement("div", { style: { fontWeight: 600 } }, a.action),
                            react_1.default.createElement("div", { style: styles.smallMuted }, (_a = a.user) !== null && _a !== void 0 ? _a : 'system',
                                " \u2014 ", (_b = a.ts) !== null && _b !== void 0 ? _b : ''),
                            a.detail && react_1.default.createElement("div", { style: { marginTop: 8 } }, a.detail)));
                    }))))))))));
}
function LoginApp() {
    const [username, setUsername] = (0, react_1.useState)('');
    const [password, setPassword] = (0, react_1.useState)('');
    const [loggedIn, setLoggedIn] = (0, react_1.useState)(false);
    (0, react_1.useEffect)(() => {
        (() => __awaiter(this, void 0, void 0, function* () {
            try {
                const res = yield fetch('/api/me', { credentials: 'include' });
                if (res.ok) {
                    const data = yield res.json().catch(() => null);
                    if (data && data.user)
                        setLoggedIn(true);
                }
            }
            catch (e) { }
        }))();
    }, []);
    const doLogin = (e) => __awaiter(this, void 0, void 0, function* () {
        if (e)
            e.preventDefault();
        try {
            const res = yield fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ username, password }) });
            if (res.ok)
                setLoggedIn(true);
            else
                alert('Login failed');
        }
        catch (e) {
            alert('Network error');
        }
    });
    const doLogout = () => {
        fetch('/api/logout', { method: 'POST', credentials: 'include' }).finally(() => setLoggedIn(false));
    };
    if (loggedIn)
        return react_1.default.createElement(Dashboard, { onLogout: doLogout });
    return (react_1.default.createElement("div", { style: Object.assign(Object.assign({}, styles.root), { display: 'flex', alignItems: 'center', justifyContent: 'center' }) },
        react_1.default.createElement("div", { style: { width: 460 } },
            react_1.default.createElement("div", { style: styles.card },
                react_1.default.createElement("h2", null, "Lightspeed"),
                react_1.default.createElement("form", { onSubmit: doLogin, style: { display: 'grid', gap: 10 } },
                    react_1.default.createElement("input", { value: username, onChange: e => setUsername(e.target.value), placeholder: "Username", style: styles.input }),
                    react_1.default.createElement("input", { value: password, onChange: e => setPassword(e.target.value), placeholder: "Password", type: "password", style: styles.input }),
                    react_1.default.createElement("div", { style: { display: 'flex', gap: 8 } },
                        react_1.default.createElement("button", { style: styles.btnPrimary, type: "submit" }, "Login")))))));
}
const rootElement = document.getElementById('root');
if (rootElement)
    (0, client_1.createRoot)(rootElement).render(react_1.default.createElement(LoginApp, null));
