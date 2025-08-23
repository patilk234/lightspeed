test('renders dashboard when session present', () => {
	document.body.innerHTML = '<div id="root"></div>';
	// simulate logged-in session
	(global as any).localStorage = {
		getItem: (k: string) => (k === 'lightspeed_session' ? 'admin' : null),
		setItem: () => {},
		removeItem: () => {}
	};
	require('../src/index');
	// Dashboard contains welcome text
	expect(document.body.innerHTML).toContain('Welcome, you are logged in!');
});
