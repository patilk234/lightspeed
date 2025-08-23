// React entry follows
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, TextField, Typography, Paper, Alert, AppBar, Toolbar, Container, Tabs, Tab, List, ListItem, ListItemButton, ListItemText, Divider, Dialog, DialogTitle, DialogContent, DialogActions, DialogContentText, IconButton, Select, MenuItem, FormControl, InputLabel } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';

function Dashboard({ onLogout }: { onLogout: () => void }) {
	const [tab, setTab] = React.useState(0);
	const [selectedSetting, setSelectedSetting] = React.useState<'users'|'audit'|'about'>('users');
			// Users management state
			const [users, setUsers] = React.useState<Array<{id:number, username:string}>>([]);
			const [audits, setAudits] = React.useState<Array<{id:number, user?:string, action:string, ts?:string, detail?:string}>>([]);
			const [auditLimit, setAuditLimit] = React.useState(50);
			const [auditOffset, setAuditOffset] = React.useState(0);
			const [auditUser, setAuditUser] = React.useState('');
			const [auditAction, setAuditAction] = React.useState('');
			const [userQuery, setUserQuery] = React.useState('');
			const [newUsername, setNewUsername] = React.useState('');
			const [newPassword, setNewPassword] = React.useState('');
			const [addDialogOpen, setAddDialogOpen] = React.useState(false);
			const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
			const [deleteTarget, setDeleteTarget] = React.useState<string | null>(null);

			const fetchUsers = async (query?: string) => {
				try {
					const q = typeof query !== 'undefined' ? query : (userQuery || '');
					const res = await fetch('/api/users?q=' + encodeURIComponent(q));
					if (res.ok) {
						const data = await res.json().catch(() => null);
						if (Array.isArray(data)) {
							setUsers(data);
						} else {
							// unexpected payload
							setUsers([]);
						}
					} else {
						// no results or server returned error -> clear list
						setUsers([]);
					}
				} catch (e) {
					console.error('fetchUsers error', e);
					setUsers([]);
				}
			};

			const addUser = async (username?: string, password?: string) => {
				try {
					const u = username ?? newUsername;
					const p = password ?? newPassword;
					const actor = localStorage.getItem('lightspeed_session') || '';
					const res = await fetch('/api/users', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json', 'X-Actor': actor },
						body: JSON.stringify({ username: u, password: p })
					});
					if (res.status === 201) {
						setNewUsername('');
						setNewPassword('');
						setAddDialogOpen(false);
						fetchUsers(''); // refresh all
					} else {
						const err = await res.text();
						alert('Error: ' + err);
					}
				} catch (e) {
					console.error(e);
				}
			};

			const performDelete = async (username: string) => {
				const actor = localStorage.getItem('lightspeed_session') || '';
				try {
					const res = await fetch('/api/users?username=' + encodeURIComponent(username), { method: 'DELETE', headers: { 'X-Actor': actor } });
					if (res.status === 204) {
						fetchUsers('');
					} else {
						const txt = await res.text();
						alert('Delete failed: ' + txt);
					}
				} catch (e) {
					console.error(e);
					alert('Delete failed');
				}
			};

			const openDeleteDialog = (username: string) => {
				setDeleteTarget(username);
				setDeleteDialogOpen(true);
			};

			const confirmDelete = async () => {
				if (!deleteTarget) return;
				await performDelete(deleteTarget);
				setDeleteTarget(null);
				setDeleteDialogOpen(false);
			};

			const cancelDelete = () => {
				setDeleteTarget(null);
				setDeleteDialogOpen(false);
			};

	const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
		setTab(newValue);
	};

	// Do not fetch users automatically; list remains empty until user triggers Search or Show all

	// Fetch audit logs when Audit logs panel is opened
	const fetchAudits = async () => {
		try {
			const q = new URLSearchParams();
			q.set('limit', String(auditLimit));
			q.set('offset', String(auditOffset));
			if (auditUser) q.set('user', auditUser);
			if (auditAction) q.set('action', auditAction);
			const res = await fetch('/api/audit?' + q.toString());
			if (res.ok) {
				const data = await res.json().catch(() => null);
				if (Array.isArray(data)) setAudits(data);
				else setAudits([]);
			} else {
				setAudits([]);
			}
		} catch (e) {
			console.error('fetchAudits error', e);
			setAudits([]);
		}
	};

	React.useEffect(() => {
		if (selectedSetting === 'audit') fetchAudits();
	}, [selectedSetting, auditLimit, auditOffset, auditUser, auditAction]);

		return (
		<Box sx={{ minHeight: '100vh', bgcolor: '#f5f5f5' }}>
			<AppBar position="fixed" color="primary" sx={{ top: 0 }}>
				<Toolbar sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
					<Box sx={{ display: 'flex', alignItems: 'center' }}>
						<Typography variant="h6" noWrap sx={{ mr: 2 }}>Lightspeed</Typography>
						<Tabs value={tab} onChange={handleTabChange} textColor="inherit" indicatorColor="secondary" aria-label="main tabs">
							<Tab label="Dashboard" id="tab-0" aria-controls="tabpanel-0" />
							<Tab label="Upload" id="tab-1" aria-controls="tabpanel-1" />
							<Tab label="Settings" id="tab-2" aria-controls="tabpanel-2" />
						</Tabs>
					</Box>
					<Button color="inherit" onClick={onLogout}>Logout</Button>
				</Toolbar>
			</AppBar>

			<Container maxWidth="lg" sx={{ pt: { xs: 10, sm: 12 }, pb: 4 }}>
				<Box sx={{ mx: 'auto', maxWidth: { xs: '100%', sm: 900, md: 900, lg: 900 } }}>
					<Paper elevation={3} sx={{ p: { xs: 2, sm: 4 } }}>
						{tab === 0 && (
							<Box role="tabpanel" id="tabpanel-0" aria-labelledby="tab-0">
								<Typography variant="h5" align="center" gutterBottom>Dashboard</Typography>
								<Typography align="center">Welcome, you are logged in!</Typography>
							</Box>
						)}
						{tab === 1 && (
							<Box role="tabpanel" id="tabpanel-1" aria-labelledby="tab-1">
								<Typography variant="h5" align="center" gutterBottom>Upload</Typography>
								<Typography align="center">Upload files here (placeholder).</Typography>
							</Box>
						)}
									{tab === 2 && (
										<Box role="tabpanel" id="tabpanel-2" aria-labelledby="tab-2">
											<Typography variant="h5" align="left" gutterBottom>Settings</Typography>
											<Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', md: 'row' } }}>
												{/* Left nav ~20% on md+, full width on xs */}
												<Box sx={{ flex: '0 0 20%', width: { xs: '100%', md: '20%' } }}>
													<Paper variant="outlined">
														<List component="nav" aria-label="settings navigation">
															<ListItemButton selected={selectedSetting === 'users'} onClick={() => setSelectedSetting('users')}>
																<ListItemText primary="Users" />
															</ListItemButton>
															<Divider />
															<ListItemButton selected={selectedSetting === 'audit'} onClick={() => setSelectedSetting('audit')}>
																<ListItemText primary="Audit logs" />
															</ListItemButton>
															<Divider />
															<ListItemButton selected={selectedSetting === 'about'} onClick={() => setSelectedSetting('about')}>
																<ListItemText primary="About" />
															</ListItemButton>
														</List>
													</Paper>
												</Box>

												{/* Right content ~80% */}
												<Box sx={{ flex: '1 1 0%', width: { xs: '100%', md: '80%' } }}>
													<Paper sx={{ p: 2 }}>
																										{selectedSetting === 'users' && (
																											<Box>
																						<Typography variant="h6" gutterBottom>Users</Typography>
																						<Typography sx={{ mb: 1 }}>Manage users</Typography>
																													<Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap' }}>
																														<TextField placeholder="Search users" size="small" value={userQuery} onChange={e => setUserQuery(e.target.value)} />
																														<Button variant="contained" onClick={() => fetchUsers()}>Search</Button>
																														<Button variant="outlined" onClick={() => { setUserQuery(''); fetchUsers(''); }}>Show all</Button>
																														<Box sx={{ flexGrow: 1 }} />
																														<Button variant="contained" onClick={() => setAddDialogOpen(true)}>Add user</Button>
																													</Box>
																						{/* Subtle list for users */}
																														{users.length === 0 ? (
																															<Typography color="text.secondary" sx={{ mt: 2 }}>No users found.</Typography>
																														) : (
																															<List>
																                                                                {users.map(u => (
																                                                                						<ListItem key={u.id} divider secondaryAction={
																                                                                							<IconButton edge="end" aria-label="delete" color="error" onClick={() => openDeleteDialog(u.username)}>
																                                                                								<DeleteIcon />
																                                                                							</IconButton>
																                                                                						}>
																                                                                							<ListItemText primary={u.username} secondary={`ID: ${u.id}`} />
																                                                                						</ListItem>
																                                                                					))}
																															</List>
																														)}
																													<Dialog open={addDialogOpen} onClose={() => setAddDialogOpen(false)}>
																														<DialogTitle>Add user</DialogTitle>
																														<DialogContent>
																															<Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
																																<TextField label="Username" value={newUsername} onChange={e => setNewUsername(e.target.value)} />
																																<TextField label="Password" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
																															</Box>
																														</DialogContent>
																														<DialogActions>
																															<Button onClick={() => setAddDialogOpen(false)}>Cancel</Button>
																															<Button variant="contained" onClick={() => addUser()}>Save user</Button>
																														</DialogActions>
																													</Dialog>

																													{/* Delete confirmation dialog */}
																													<Dialog open={deleteDialogOpen} onClose={cancelDelete}>
																														<DialogTitle>Delete user</DialogTitle>
																														<DialogContent>
																															<DialogContentText>
																																Are you sure you want to delete user "{deleteTarget}"? This action cannot be undone.
																															</DialogContentText>
																														</DialogContent>
																														<DialogActions>
																															<Button onClick={cancelDelete}>Cancel</Button>
																															<Button color="error" variant="contained" onClick={confirmDelete}>Delete</Button>
																														</DialogActions>
																													</Dialog>
																					</Box>
																				)}
																				{selectedSetting === 'audit' && (
																					<Box>
																						<Typography variant="h6" gutterBottom>Audit logs</Typography>
																						<Typography sx={{ mb: 1 }}>Recent activity by users and system</Typography>
																						{/* Pagination & filters */}
																						<Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 2, flexWrap: 'wrap' }}>
																							<Button variant="outlined" onClick={() => setAuditOffset(Math.max(0, auditOffset - auditLimit))} disabled={auditOffset === 0}>Prev</Button>
																							<Button variant="outlined" onClick={() => setAuditOffset(auditOffset + auditLimit)} disabled={audits.length < auditLimit}>Next</Button>
																							<Box sx={{ width: 16 }} />
																							<FormControl size="small" sx={{ minWidth: 120 }}>
																								<InputLabel id="audit-limit-label">Page size</InputLabel>
																								<Select labelId="audit-limit-label" value={auditLimit} label="Page size" onChange={(e) => { setAuditLimit(Number(e.target.value)); setAuditOffset(0); }}>
																									<MenuItem value={10}>10</MenuItem>
																									<MenuItem value={25}>25</MenuItem>
																									<MenuItem value={50}>50</MenuItem>
																									<MenuItem value={100}>100</MenuItem>
																								</Select>
																							</FormControl>
																							<Box sx={{ flexGrow: 1 }} />
																							<Typography variant="body2">Page {Math.floor(auditOffset / auditLimit) + 1}</Typography>
																						</Box>
																						{audits.length === 0 ? (
																							<Typography color="text.secondary" sx={{ mt: 2 }}>No audit logs.</Typography>
																						) : (
																							<List>
																								{audits.map(a => (
																									<ListItem key={a.id} divider>
																										<ListItemText primary={a.action} secondary={`${a.user ?? 'system'} — ${a.ts ?? ''}${a.detail ? ' — ' + a.detail : ''}`} />
																									</ListItem>
																								))}
																							</List>
																						)}
																					</Box>
																				)}
																				{selectedSetting === 'about' && (
															<Box>
																<Typography variant="h6" gutterBottom>About</Typography>
																<Typography sx={{ mb: 1 }}>Lightspeed — quick file drops and downloads demo.</Typography>
																<Typography variant="caption">Version: 0.1.0</Typography>
															</Box>
														)}
													</Paper>
												</Box>
											</Box>
										</Box>
									)}
					</Paper>
				</Box>
			</Container>
		</Box>
	);
}

function Login() {
	const [username, setUsername] = useState('');
	const [password, setPassword] = useState('');
	const [message, setMessage] = useState<string | null>(null);
	const [success, setSuccess] = useState(false);
	// initialize loggedIn synchronously from localStorage to avoid a flash of the wrong UI
	const [loggedIn, setLoggedIn] = useState<boolean>(() => {
		try {
			return !!localStorage.getItem('lightspeed_session');
		} catch (e) {
			return false;
		}
	});

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setMessage(null);
		setSuccess(false);
		try {
			const res = await fetch('/api/login', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ username, password }),
			});
			if (res.ok) {
				setMessage('Login successful!');
				setSuccess(true);
				localStorage.setItem('lightspeed_session', username);
				setTimeout(() => setLoggedIn(true), 700);
			} else {
				const data = await res.json().catch(() => ({ error: 'Invalid credentials' }));
				setMessage(data.error || 'Invalid credentials');
				setSuccess(false);
			}
		} catch (err) {
			setMessage('Network error. Please try again.');
			setSuccess(false);
		}
	};

	const handleLogout = () => {
		localStorage.removeItem('lightspeed_session');
		setLoggedIn(false);
		setMessage(null);
		setSuccess(false);
	};

	if (loggedIn) return <Dashboard onLogout={handleLogout} />;

	return (
		<Box sx={{ minHeight: '100vh', bgcolor: '#f5f5f5', pb: 4 }}>
			<Container maxWidth="sm" sx={{ pt: { xs: 10, sm: 12 } }}>
				<Paper elevation={3} sx={{ p: { xs: 2, sm: 4 } }}>
					<Typography variant="h5" align="center" gutterBottom>Login</Typography>
					<Box component="form" onSubmit={handleSubmit}>
						<TextField
							label="Username"
							variant="outlined"
							fullWidth
							margin="normal"
							value={username}
							onChange={e => setUsername(e.target.value)}
							required
						/>
						<TextField
							label="Password"
							type="password"
							variant="outlined"
							fullWidth
							margin="normal"
							value={password}
							onChange={e => setPassword(e.target.value)}
							required
						/>
						<Button type="submit" variant="contained" color="primary" fullWidth sx={{ mt: 2 }}>Login</Button>
					</Box>
					{message && (
						<Alert severity={success ? 'success' : 'error'} sx={{ mt: 2 }}>{message}</Alert>
					)}
				</Paper>
			</Container>
		</Box>
	);
}

const rootElement = document.getElementById('root');
if (rootElement) {
	createRoot(rootElement).render(<Login />);
}
