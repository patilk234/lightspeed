test('renders hello user', () => {
	document.body.innerHTML = '<div id="root"></div>';
	require('../src/index');
	expect(document.getElementById('root')?.innerHTML).toBe('<h1>Hello user</h1>');
});
