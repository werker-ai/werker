import { expect, test } from 'vitest';
import { Pace } from './pace.ts';

test('time that is held does not count', () => {
	let clock = 100;
	const pace = new Pace(() => clock);

	clock = 150;
	expect(pace.now()).toBe(150);

	pace.hold();
	clock = 400;
	expect(pace.now()).toBe(150);

	pace.go_on();
	clock = 420;
	expect(pace.now()).toBe(170);
});

test('a script waits while time is held', async () => {
	const pace = new Pace(() => 0);
	const seen: string[] = [];

	pace.hold();
	const script = pace.passing().then(() => seen.push('went on'));
	await Promise.resolve();
	expect(seen).toEqual([]);

	pace.go_on();
	await script;
	expect(seen).toEqual(['went on']);
});
