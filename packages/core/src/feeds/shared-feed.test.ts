import { expect, test, vi } from 'vitest';
import { SharedFeed } from './shared-feed.ts';

/** A source the test pushes values into, counting how often it starts. */
function pushed<T>() {
	let push: (value: T) => void = () => {};
	let fail: (cause: unknown) => void = () => {};
	const stopped = vi.fn();

	const start = vi.fn(async function* (signal: AbortSignal) {
		const queue: T[] = [];
		let failure: { error: unknown } | undefined;
		let wake: (() => void) | undefined;
		push = (value) => {
			queue.push(value);
			wake?.();
		};

		fail = (error) => {
			failure = { error };
			wake?.();
		};

		signal.addEventListener('abort', () => {
			stopped();
			wake?.();
		});

		while (!signal.aborted) {
			if (queue.length) {
				yield queue.shift()!;
				continue;
			}

			if (failure) throw failure.error;
			await new Promise<void>((resolve) => {
				wake = resolve;
			});
		}
	});

	return {
		start,
		stopped,
		push: (value: T) => push(value),
		fail: (cause: unknown) => fail(cause),
	};
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('consumers of one key share one source', async () => {
	const feed = new SharedFeed<number>();
	const source = pushed<number>();
	const first = feed.follow('a', source.start);
	const second = feed.follow('a', source.start);
	const a = first.next();
	const b = second.next();
	await tick();
	source.push(1);
	await expect(a).resolves.toEqual({ done: false, value: 1 });
	await expect(b).resolves.toEqual({ done: false, value: 1 });
	expect(source.start).toHaveBeenCalledOnce();
	await first.return();
	await second.return();
});

test('a late consumer gets the latest value straight away', async () => {
	const feed = new SharedFeed<number>();
	const source = pushed<number>();
	const first = feed.follow('a', source.start);
	const waiting = first.next();
	await tick();
	source.push(1);
	await waiting;
	const late = feed.follow('a', source.start);
	await expect(late.next()).resolves.toEqual({
		done: false,
		value: 1,
	});
	await first.return();
	await late.return();
});

test('the source stops when its last consumer leaves, and starts again later', async () => {
	const feed = new SharedFeed<number>();
	const source = pushed<number>();
	const first = feed.follow('a', source.start);
	const second = feed.follow('a', source.start);
	void first.next();
	void second.next();
	await tick();
	source.push(1);
	await tick();
	await first.return();
	expect(source.stopped).not.toHaveBeenCalled();
	await second.return();
	expect(source.stopped).toHaveBeenCalledOnce();
	expect(feed.size).toBe(0);

	const again = feed.follow('a', source.start);
	const next = again.next();
	await tick();
	expect(source.start).toHaveBeenCalledTimes(2);
	// Nothing left over from the stopped source.
	source.push(2);
	await expect(next).resolves.toEqual({ done: false, value: 2 });
	await again.return();
});

test('keys do not share', async () => {
	const feed = new SharedFeed<string>();
	const a = pushed<string>();
	const b = pushed<string>();
	const for_a = feed.follow('a', a.start);
	const for_b = feed.follow('b', b.start);
	const next_a = for_a.next();
	const next_b = for_b.next();
	await tick();
	a.push('a');
	b.push('b');
	await expect(next_a).resolves.toMatchObject({ value: 'a' });
	await expect(next_b).resolves.toMatchObject({ value: 'b' });
	await for_a.return();
	await for_b.return();
});

test('a failing source fails its consumers, and the next one starts fresh', async () => {
	const feed = new SharedFeed<number>();
	const source = pushed<number>();
	const first = feed.follow('a', source.start);
	const waiting = first.next();
	await tick();
	source.fail(new Error('database gone'));
	await expect(waiting).rejects.toThrow('database gone');
	expect(feed.size).toBe(0);

	const again = feed.follow('a', source.start);
	const next = again.next();
	await tick();
	source.push(3);
	await expect(next).resolves.toMatchObject({ value: 3 });
	await again.return();
});

test('a consumer ends when its request is aborted', async () => {
	const feed = new SharedFeed<number>();
	const source = pushed<number>();
	const controller = new AbortController();
	const consumer = feed.follow('a', source.start, controller.signal);
	const waiting = consumer.next();
	await tick();
	controller.abort();
	await expect(waiting).resolves.toEqual({
		done: true,
		value: undefined,
	});
	expect(source.stopped).toHaveBeenCalledOnce();
});
