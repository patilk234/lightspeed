// React entry follows
import React, { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Box, Button, TextField, Typography, Paper, Alert, AppBar, Toolbar, Container, Tabs, Tab, List, ListItem, ListItemButton, ListItemText, Divider, Dialog, DialogTitle, DialogContent, DialogActions, DialogContentText, IconButton, Select, MenuItem, FormControl, InputLabel, LinearProgress } from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';

function Dashboard({ onLogout }: { onLogout: () => void }) {
	const [tab, setTab] = React.useState(0);
	const [uploadsList, setUploadsList] = React.useState<Array<any>>([]);
	const [uploadsTotal, setUploadsTotal] = React.useState<number>(0);
	const [uploadsLimit, setUploadsLimit] = React.useState<number>(10);
	const [uploadsOffset, setUploadsOffset] = React.useState<number>(0);
	const [uploadQuery, setUploadQuery] = React.useState<string>('');
	const [propsDialogOpen, setPropsDialogOpen] = React.useState(false);
	const [propsTarget, setPropsTarget] = React.useState<any>(null);
			const [uploadDeleteOpen, setUploadDeleteOpen] = React.useState(false);
			const [uploadDeleteTarget, setUploadDeleteTarget] = React.useState<any>(null);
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
			const [uploadStatus, setUploadStatus] = React.useState('');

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

			const doUpload = async (file: File) => {
				// chunked upload with persistent progress
				const CHUNK_SIZE = 1024 * 256; // 256KB
				const uploadId = String(Date.now()) + '_' + Math.random().toString(36).slice(2,8);
				const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
				const actor = localStorage.getItem('lightspeed_session') || '';

				// persist upload metadata so it survives refresh
				const meta = { uploadId, name: file.name, size: file.size, totalChunks };
				localStorage.setItem('upload_meta_' + uploadId, JSON.stringify(meta));
				// track progress per uploadId
				const updateProgress = (doneChunks: number) => {
					const state = { uploadId, doneChunks, totalChunks, name: file.name };
					localStorage.setItem('upload_state_' + uploadId, JSON.stringify(state));
					// trigger UI update by setting uploadsList state (no-op fetch) — we rely on reading localStorage in effect
					setUploadsList(u => [...u]);
				};

					// for aborting we keep controller in memory
					const controller = new AbortController();
					( (window as any)._uploadControllers = (window as any)._uploadControllers || {} ) [uploadId] = controller;

				let uploadedBytes = 0;
				for (let idx = 0; idx < totalChunks; idx++) {
					// if chunk already uploaded (from previous run), skip
					const existing = localStorage.getItem('upload_state_' + uploadId);
					if (existing) {
						try {
							const st = JSON.parse(existing);
							if (st.doneChunks >= idx+1) { continue }
						} catch {}
					}
					const start = idx * CHUNK_SIZE;
					const end = Math.min(file.size, start + CHUNK_SIZE);
					const blob = file.slice(start, end);
					try {
						const start = performance.now();
						const res = await fetch('/api/upload', { method: 'POST', body: blob, signal: controller.signal, headers: { 'X-Actor': actor, 'X-Upload-Id': uploadId, 'X-Chunk-Index': String(idx), 'X-Chunk-Total': String(totalChunks), 'X-File-Name': file.name } as any });
						const duration = (performance.now() - start) / 1000; // seconds
						const speed = blob.size / Math.max(duration, 0.001); // bytes/sec
						// smooth speed with an exponential moving average to reduce UI flicker
						const alpha = 0.2; // smoothing factor (0..1) — lower is smoother
						// use an in-memory cache to avoid writing to localStorage every chunk; persist at most once/sec
						( (window as any)._uploadSpeedCache = (window as any)._uploadSpeedCache || {} );
						const cacheEntry = (window as any)._uploadSpeedCache[uploadId] = (window as any)._uploadSpeedCache[uploadId] || { avgSpeed: 0, lastSaved: 0 };
						let avgSpeed = speed;
						if (typeof cacheEntry.avgSpeed === 'number' && cacheEntry.avgSpeed > 0) {
							avgSpeed = alpha * speed + (1 - alpha) * cacheEntry.avgSpeed;
						}
						// update in-memory cache
						cacheEntry.avgSpeed = avgSpeed;
						const now = Date.now();
						// persist to localStorage at most once per second per upload
						if (!cacheEntry.lastSaved || (now - cacheEntry.lastSaved) >= 1000) {
							const speedState = { uploadId, speed, avgSpeed, ts: now };
							try { localStorage.setItem('upload_speed_' + uploadId, JSON.stringify(speedState)); } catch (e) { /* ignore quota errors */ }
							cacheEntry.lastSaved = now;
						}
						if (res.status === 201 || res.status === 200) {
							updateProgress(idx+1);
							// if server returned assembled filename (json), append to list
							if (res.headers.get('Content-Type')?.includes('application/json')) {
								const data = await res.json().catch(() => null);
								if (data && data.stored) {
									// final file created; refresh list
									fetchUploads();
									localStorage.removeItem('upload_meta_' + uploadId);
									localStorage.removeItem('upload_state_' + uploadId);
									break;
								}
							}
						} else {
							console.error('chunk upload failed', await res.text());
							throw new Error('chunk failed');
						}
					} catch (e) {
						console.error('chunk error', e);
						// stop and leave state in localStorage so UI can resume later
						return;
					}
				}
				// cleanup controller
				delete (window as any)._uploadControllers[uploadId];
				// all chunks sent; ensure list refreshed
				fetchUploads();
				setUploadStatus('Upload queued/completed');
			};

			// effect: read persistent upload_state_* keys and expose them for UI
			const [persistedUploads, setPersistedUploads] = React.useState<Array<any>>([]);
			React.useEffect(() => {
				const load = () => {
					const out: any[] = [];
					for (let i = 0; i < localStorage.length; i++) {
						const k = localStorage.key(i);
						if (!k) continue;
						if (k.startsWith('upload_state_')) {
							try {
								const v = JSON.parse(localStorage.getItem(k) || '{}');
								out.push(v);
							} catch {}
						}
					}
					setPersistedUploads(out);
				};
				load();
				window.addEventListener('storage', load);
				// poll more frequently but not too frequently to avoid UI jitter
				const iv = setInterval(load, 500);
				return () => { window.removeEventListener('storage', load); clearInterval(iv); };
			}, []);

		// helper to format bytes/sec into human readable speed string
		function formatSpeed(bytesPerSec: number) {
			if (!bytesPerSec || bytesPerSec <= 0) return '—';
			const k = 1024;
			const sizes = ['B/s', 'KB/s', 'MB/s', 'GB/s', 'TB/s'];
			const i = Math.floor(Math.log(bytesPerSec) / Math.log(k));
			const value = bytesPerSec / Math.pow(k, i);
			// show one decimal for KB/MB, two for B
			const precision = i === 0 ? 0 : (i === 1 ? 1 : 2);
			return parseFloat(value.toFixed(precision)) + ' ' + sizes[i];
		}

			const cancelDelete = () => {
				setDeleteTarget(null);
				setDeleteDialogOpen(false);
			};

	const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
		setTab(newValue);
	};

	// Do not fetch users automatically; list remains empty until user triggers Search or Show all

	// fetch uploads for dashboard
	const fetchUploads = async () => {
		try {
			const q = new URLSearchParams();
			q.set('limit', String(uploadsLimit));
			q.set('offset', String(uploadsOffset));
			if (uploadQuery) q.set('q', uploadQuery);
			const res = await fetch('/api/uploads?' + q.toString());
			if (res.ok) {
				const data = await res.json().catch(() => null);
				if (data && Array.isArray(data.entries)) {
					setUploadsList(data.entries);
					setUploadsTotal(typeof data.total === 'number' ? data.total : data.entries.length);
				} else {
					setUploadsList([]);
					setUploadsTotal(0);
				}
			} else {
				setUploadsList([]);
				setUploadsTotal(0);
			}
		} catch (e) { console.error('fetchUploads', e); setUploadsList([]); setUploadsTotal(0); }
	};

	useEffect(() => { fetchUploads(); }, []);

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
								<Box sx={{ mt: 3 }}>
									<Typography variant="h6">Uploaded files</Typography>
									{/* show in-progress uploads persisted in localStorage */}
									{persistedUploads.length > 0 && (
										<Box sx={{ mb: 2 }}>
											<Typography variant="subtitle1">Active uploads</Typography>
											{persistedUploads.map(p => (
												<Box key={p.uploadId} sx={{ display: 'flex', alignItems: 'center', gap: 2, mb: 1 }}>
													<Box sx={{ flex: 1 }}>
														<Typography variant="body2">{p.name}</Typography>
														<Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
															<Box sx={{ flex: 1 }}>
																<LinearProgress variant="determinate" value={Math.min(100, (p.doneChunks / Math.max(1, p.totalChunks)) * 100)} sx={{ width: '100%', height: 10, borderRadius: 1 }} />
															</Box>
															<Typography variant="caption" sx={{ width: 48, textAlign: 'right' }}>{Math.floor((p.doneChunks / Math.max(1, p.totalChunks)) * 100)}%</Typography>
														</Box>
													</Box>
													<Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
														<Typography variant="caption">{p.doneChunks}/{p.totalChunks}</Typography>
														<Typography variant="caption" sx={{ mt: 0.5 }}>
															{(() => {
																const s = localStorage.getItem('upload_speed_' + p.uploadId);
																if (!s) return '—';
																try {
																	const sp = JSON.parse(s);
																	// prefer averaged speed to reduce jitter
																	const val = (typeof sp.avgSpeed === 'number') ? sp.avgSpeed : sp.speed;
																	return formatSpeed(val);
																} catch { return '—'; }
															})()}
														</Typography>
														<Button size="small" color="error" onClick={async () => {
															// cancel in-progress fetch if present
															const controllers = (window as any)._uploadControllers || {};
															if (controllers[p.uploadId]) controllers[p.uploadId].abort();
															// call server to cleanup
															const actor = localStorage.getItem('lightspeed_session') || '';
															await fetch('/api/upload/abort', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Actor': actor }, body: JSON.stringify({ upload_id: p.uploadId }) });
															// remove persisted state
															localStorage.removeItem('upload_state_' + p.uploadId);
															localStorage.removeItem('upload_meta_' + p.uploadId);
															localStorage.removeItem('upload_speed_' + p.uploadId);
															setPersistedUploads(prev => prev.filter(x => x.uploadId !== p.uploadId));
															fetchUploads();
														}}>Abort</Button>
													</Box>
												</Box>
											))}
										</Box>
									)}
									{/* Controls: always visible so user can search or change page size even when no results */}
									<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
										<TextField size="small" placeholder="Search files" value={uploadQuery} onChange={e => setUploadQuery(e.target.value)} />
										<Button variant="outlined" onClick={() => { setUploadsOffset(0); fetchUploads(); }}>Search</Button>
										<Button variant="text" onClick={() => { setUploadQuery(''); setUploadsOffset(0); fetchUploads(); }}>Clear</Button>
										<Box sx={{ flexGrow: 1 }} />
										<FormControl size="small" sx={{ minWidth: 120 }}>
											<Select value={uploadsLimit} onChange={(e) => { setUploadsLimit(Number(e.target.value)); setUploadsOffset(0); fetchUploads(); }}>
												<MenuItem value={5}>5</MenuItem>
												<MenuItem value={10}>10</MenuItem>
												<MenuItem value={25}>25</MenuItem>
												<MenuItem value={50}>50</MenuItem>
											</Select>
										</FormControl>
									</Box>
									{uploadsList.length === 0 ? (
										<Typography color="text.secondary">No files match your search.</Typography>
									) : (
										<List>
											{uploadsList.map((f) => (
												<ListItem key={f.stored} divider secondaryAction={
													<Box>
														<Button size="small" onClick={() => { window.location.href = '/api/uploads/download?name=' + encodeURIComponent(f.stored); }}>Download</Button>
														<Button size="small" color="error" onClick={() => { setUploadDeleteTarget(f); setUploadDeleteOpen(true); }}>Delete</Button>
														<Button size="small" onClick={async () => { setPropsTarget(f); setPropsDialogOpen(true); }}>Properties</Button>
													</Box>
												}>
												<ListItemText primary={f.name} secondary={`Size: ${formatBytes(f.size)} • Modified: ${f.ts}`} />
												</ListItem>
											))}
											</List>
										)}
										{/* Pagination controls: always rendered below list or no-results message */}
										<Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
										<Button variant="outlined" onClick={() => { const no = Math.max(0, uploadsOffset - uploadsLimit); setUploadsOffset(no); fetchUploads(); }} disabled={uploadsOffset === 0}>Prev</Button>
										<Button variant="outlined" onClick={() => { const no = uploadsOffset + uploadsLimit; if (no < uploadsTotal) { setUploadsOffset(no); fetchUploads(); } }} disabled={uploadsOffset + uploadsLimit >= uploadsTotal}>Next</Button>
										<Typography variant="body2">Page {Math.floor(uploadsOffset / uploadsLimit) + 1} of {Math.max(1, Math.ceil(uploadsTotal / uploadsLimit))}</Typography>
									</Box>
								</Box>
							</Box>
						)}
						{tab === 1 && (
							<Box role="tabpanel" id="tabpanel-1" aria-labelledby="tab-1">
								<Typography variant="h5" align="center" gutterBottom>Upload</Typography>
								<Typography align="center" sx={{ mb: 2 }}>Drag & drop a file here or click to choose a file to upload.</Typography>
								<Box sx={{ display: 'flex', justifyContent: 'center' }}>
									<Box sx={{ border: '2px dashed #ccc', p: 4, width: 480, textAlign: 'center' }}
										onDragOver={(e) => e.preventDefault()}
										onDrop={async (e) => { e.preventDefault(); if (e.dataTransfer?.files?.length) await doUpload(e.dataTransfer.files[0]); }}>
										<input type="file" id="file-input" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) doUpload(f); }} />
										<label htmlFor="file-input">
											<Button variant="outlined" component="span">Choose file</Button>
										</label>
										<Typography variant="body2" sx={{ mt: 1 }}>or drop file here</Typography>
									</Box>
								</Box>
								<Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
									<Typography variant="body2" color="text.secondary">{uploadStatus}</Typography>
								</Box>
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

																													{/* properties dialog moved to top-level so it can open from Dashboard */}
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
								{/* Properties dialog instance for uploaded files */}
								<PropsDialog open={propsDialogOpen} target={propsTarget} onClose={() => setPropsDialogOpen(false)} />

								{/* Upload delete confirmation dialog */}
								<Dialog open={uploadDeleteOpen} onClose={() => { setUploadDeleteOpen(false); setUploadDeleteTarget(null); }}>
									<DialogTitle>Delete file</DialogTitle>
									<DialogContent>
										<DialogContentText>
											Are you sure you want to delete file "{uploadDeleteTarget?.name}"? This action cannot be undone.
										</DialogContentText>
									</DialogContent>
									<DialogActions>
										<Button onClick={() => { setUploadDeleteOpen(false); setUploadDeleteTarget(null); }}>Cancel</Button>
										<Button color="error" variant="contained" onClick={async () => {
											if (!uploadDeleteTarget) return;
											const actor = localStorage.getItem('lightspeed_session') || '';
											const res = await fetch('/api/uploads?name=' + encodeURIComponent(uploadDeleteTarget.stored), { method: 'DELETE', headers: { 'X-Actor': actor } });
											if (res.status === 204) {
												setUploadDeleteOpen(false);
												setUploadDeleteTarget(null);
												fetchUploads();
											} else {
												const txt = await res.text();
												alert('Delete failed: ' + txt);
											}
										}}>
										Delete
										</Button>
									</DialogActions>
								</Dialog>
							</Box>
					);
}

// Note: Dialog rendered at top-level so it isn't nested inside Settings block
function PropsDialog({ open, target, onClose }: { open: boolean, target: any, onClose: () => void }) {
	return (
		<Dialog open={open} onClose={onClose}>
			<DialogTitle>File properties</DialogTitle>
			<DialogContent>
					{target ? (
						<Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
							{(() => {
								const imgExts = ['png','jpg','jpeg','gif','webp','svg'];
								if (target.ext && imgExts.includes(String(target.ext).toLowerCase())) {
									return (
										<Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
											<img src={'/api/uploads/download?name=' + encodeURIComponent(target.stored)} alt={target.name} style={{ maxWidth: '100%', maxHeight: 240, borderRadius: 8, boxShadow: '0 1px 6px rgba(0,0,0,0.2)' }} onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
										</Box>
									);
								}
								return null;
							})()}
							<Typography><strong>Name:</strong> {target.name}</Typography>
							<Typography><strong>Stored filename:</strong> {target.stored}</Typography>
							<Typography><strong>Size:</strong> {formatBytes(target.size)}</Typography>
							<Typography><strong>Modified:</strong> {target.ts}</Typography>
							<Typography><strong>Extension:</strong> {target.ext}</Typography>
						</Box>
					) : null}
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose}>Close</Button>
				<Button onClick={() => { if (target) window.location.href = '/api/uploads/download?name='+encodeURIComponent(target.stored); }}>Download</Button>
			</DialogActions>
		</Dialog>
	);
}

// helper to format bytes into human readable string
function formatBytes(bytes: number) {
	if (bytes === 0) return '0 B';
	const k = 1024;
	const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
	const i = Math.floor(Math.log(bytes) / Math.log(k));
	return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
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
