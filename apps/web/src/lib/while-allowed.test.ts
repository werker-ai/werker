import { expect, test, vi } from 'vitest';
import { while_allowed } from './while-allowed.ts';

async function* values(count: number, tick: () => void) {
	for (let value = 1; value <= count; value++) {
		tick();
		yield value;
	}
}

async function collect<T>(source: AsyncIterable<T>) {
	const seen: T[] = [];

	for await (const value of source) seen.push(value);

	return seen;
}

test('does not ask again before the recheck time has passed', async () => {
	let time = 0;
	const allowed = vi.fn(async () => true);

	const seen = await collect(
		while_allowed(
			values(3, () => (time += 10)),
			allowed,
			{ recheck_ms: 100, now: () => time },
		),
	);

	expect(seen).toEqual([1, 2, 3]);
	expect(allowed).not.toHaveBeenCalled();
});

test('asks again once the recheck time has passed, then waits again', async () => {
	let time = 0;
	const allowed = vi.fn(async () => true);

	const seen = await collect(
		while_allowed(
			values(4, () => (time += 60)),
			allowed,
			{ recheck_ms: 100, now: () => time },
		),
	);

	expect(seen).toEqual([1, 2, 3, 4]);
	// At 120 and at 240.
	expect(allowed).toHaveBeenCalledTimes(2);
});

test('ends without sending once access is lost', async () => {
	let time = 0;

	const seen = await collect(
		while_allowed(
			values(5, () => (time += 60)),
			async () => false,
			{ recheck_ms: 100, now: () => time },
		),
	);

	expect(seen).toEqual([1]);
});
