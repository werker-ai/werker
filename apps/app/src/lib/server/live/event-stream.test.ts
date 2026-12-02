import type { Membership } from '@werkerai/domain';
import { expect, test, vi } from 'vitest';
import { event_stream } from './event-stream.ts';

// The session check is covered by live.test.ts; here every value passes.
vi.mock('./live.ts', () => ({
	while_permitted: (...args: [object, object, string, object]) =>
		args[3],
}));

const membership: Membership = {
	workspace_id: 'workspace-1',
	workspace_name: 'Workspace',
	role: 'owner',
};

const request = (signal?: AbortSignal) => ({
	request: new Request('http://localhost/activity', { signal }),
});

async function* values(...items: unknown[]) {
	for (const item of items) yield item;
}

test('sends each feed value as a named event, null for nothing', async () => {
	const response = event_stream(request(), membership, 'view:agent', {
		thread: () => values({ subject: 'Launch' }, undefined),
	});

	expect(response.headers.get('content-type')).toBe(
		'text/event-stream',
	);
	expect(await response.text()).toBe(
		'event: thread\ndata: {"subject":"Launch"}\n\n' +
			'event: thread\ndata: null\n\n',
	);
});

test('ends every feed when the browser goes', async () => {
	const browser = new AbortController();
	let feed_signal: AbortSignal | undefined;

	const response = event_stream(
		request(browser.signal),
		membership,
		'view:agent',
		{
			thread: (signal) => {
				feed_signal = signal;

				return values();
			},
		},
	);

	browser.abort();
	await response.body?.cancel();

	expect(feed_signal?.aborted).toBe(true);
});
