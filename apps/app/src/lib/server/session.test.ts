import { expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ set: vi.fn() }));

vi.mock('$app/server', () => ({
	getRequestEvent: () => ({ cookies: { set: mocks.set } }),
}));

import { set_cookies, with_session } from './session.js';

const session_cookies = [
	{ name: 'session', value: 'a b', options: { path: '/' } },
	{ name: 'workspace', value: 'workspace-a', options: { path: '/' } },
];

test('set_cookies sets each cookie on the current request, in order', () => {
	set_cookies(session_cookies);
	expect(mocks.set.mock.calls).toEqual([
		['session', 'a b', { path: '/' }],
		['workspace', 'workspace-a', { path: '/' }],
	]);
});

test('with_session replaces the cookie header and keeps the others', () => {
	const headers = with_session(
		new Headers({ cookie: 'old=1', accept: 'text/html' }),
		session_cookies,
	);

	expect(headers.get('cookie')).toBe(
		'session=a%20b; workspace=workspace-a',
	);
	expect(headers.get('accept')).toBe('text/html');
});
