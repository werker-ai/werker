import { afterEach, expect, test, vi } from 'vitest';
import { streaming_fetch } from './transport.ts';

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

function stream() {
	vi.useFakeTimers();
	let source: ReadableStreamDefaultController<Uint8Array>;

	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			source = controller;
		},
	});

	vi.stubGlobal('fetch', async () => new Response(body));

	return {
		response: streaming_fetch('https://example.test'),
		send: () => source.enqueue(Uint8Array.of(65)),
		end: () => source.close(),
	};
}

test('model data keeps a stream alive beyond one minute and completion releases the timer', async () => {
	const feed = stream();
	const text = (await feed.response).text();

	for (let i = 0; i < 3; i++) {
		await vi.advanceTimersByTimeAsync(45_000);
		feed.send();
	}

	feed.end();
	expect(await text).toBe('AAA');
	await vi.advanceTimersByTimeAsync(0);
	expect(vi.getTimerCount()).toBe(0);
});

test('a stalled body fails a minute after the last data', async () => {
	const feed = stream();

	const reading = expect(
		(await feed.response).text(),
	).rejects.toMatchObject({ name: 'TimeoutError' });

	await vi.advanceTimersByTimeAsync(45_000);
	feed.send();
	await vi.advanceTimersByTimeAsync(60_000);
	await reading;
});

test('cancelling a stream releases its timer', async () => {
	const feed = stream();
	await (await feed.response).body?.cancel();
	await vi.advanceTimersByTimeAsync(0);
	expect(vi.getTimerCount()).toBe(0);
});
