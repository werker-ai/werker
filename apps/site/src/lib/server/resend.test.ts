import { afterEach, expect, test, vi } from 'vitest';
import { add_contact } from './resend.ts';

afterEach(() => vi.unstubAllGlobals());

test('a contact that exists is still added to the segment', async () => {
	const fetch = vi
		.fn()
		.mockResolvedValueOnce(new Response(null, { status: 409 }))
		.mockResolvedValueOnce(new Response(null, { status: 200 }));

	vi.stubGlobal('fetch', fetch);
	await add_contact('fixture', 'ana@example.com', 'seg');

	expect(fetch.mock.calls.map(([url]) => url)).toEqual([
		'https://api.resend.com/contacts',
		'https://api.resend.com/contacts/ana%40example.com/segments/seg',
	]);
});

test('a refused segment fails, without the key or address', async () => {
	vi.stubGlobal(
		'fetch',
		vi.fn(async () => new Response('private', { status: 401 })),
	);

	await expect(
		add_contact('fixture', 'ana@example.com', 'seg'),
	).rejects.toThrow(/^Resend answered 401\.$/);
});
