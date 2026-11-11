import { expect, test, vi } from 'vitest';
import { wakes } from './wakes.ts';

function subscription() {
	let wake = () => {};
	const unsubscribe = vi.fn();

	return {
		wake: () => wake(),
		unsubscribe,
		subscribe: vi.fn(async (handler: () => void) => {
			wake = handler;

			return unsubscribe;
		}),
	};
}

test('yields straight away, after subscribing', async () => {
	const source = subscription();
	const iterator = wakes(source.subscribe, { settle_ms: 0 });
	await expect(iterator.next()).resolves.toEqual({
		done: false,
		value: undefined,
	});
	expect(source.subscribe).toHaveBeenCalledOnce();
	await iterator.return();
});

test('a burst of wakes causes one yield', async () => {
	vi.useFakeTimers();

	try {
		const source = subscription();
		const iterator = wakes(source.subscribe, { settle_ms: 50 });
		await iterator.next();
		const seen = vi.fn();
		const next = iterator.next().then(seen);
		source.wake();
		source.wake();
		await vi.advanceTimersByTimeAsync(49);
		expect(seen).not.toHaveBeenCalled();
		source.wake();
		await vi.advanceTimersByTimeAsync(1);
		await next;
		expect(seen).toHaveBeenCalledOnce();
		const later = vi.fn();
		void iterator.next().then(later);
		await vi.advanceTimersByTimeAsync(1_000);
		expect(later).not.toHaveBeenCalled();
		source.wake();
		await vi.advanceTimersByTimeAsync(50);
		expect(later).toHaveBeenCalledOnce();
		await iterator.return();
	} finally {
		vi.useRealTimers();
	}
});

test('a wake during the read is not lost', async () => {
	const source = subscription();
	const iterator = wakes(source.subscribe, { settle_ms: 0 });
	await iterator.next();
	// The consumer is still reading when this arrives.
	source.wake();
	await expect(iterator.next()).resolves.toMatchObject({
		done: false,
	});
	await iterator.return();
});

test('wakes on the fallback interval when nothing is published', async () => {
	vi.useFakeTimers();

	try {
		const source = subscription();

		const iterator = wakes(source.subscribe, {
			settle_ms: 0,
			fallback_ms: 1_000,
		});

		await iterator.next();
		const seen = vi.fn();
		void iterator.next().then(seen);
		await vi.advanceTimersByTimeAsync(999);
		expect(seen).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(seen).toHaveBeenCalledOnce();
		await iterator.return();
	} finally {
		vi.useRealTimers();
	}
});

test('ends and unsubscribes when the request is aborted', async () => {
	const source = subscription();
	const controller = new AbortController();

	const iterator = wakes(source.subscribe, {
		signal: controller.signal,
		settle_ms: 0,
	});

	await iterator.next();
	const next = iterator.next();
	controller.abort();
	await expect(next).resolves.toEqual({
		done: true,
		value: undefined,
	});
	expect(source.unsubscribe).toHaveBeenCalledOnce();
});

test('unsubscribes when the consumer stops iterating', async () => {
	const source = subscription();

	for await (const _ of wakes(source.subscribe, { settle_ms: 0 })) {
		break;
	}

	expect(source.unsubscribe).toHaveBeenCalledOnce();
});
