import { expect, test } from 'vitest';
import { send_limit } from './send-limit.ts';

test('the same request is emailed once in 10 minutes', () => {
	let now = 0;
	const limit = send_limit(() => now);

	expect(limit.ask('use:ana')).toBe('send');
	expect(limit.ask('use:ana')).toBe('recent');
	expect(limit.ask('host:ana')).toBe('send');
	now += 10 * 60_000;
	expect(limit.ask('use:ana')).toBe('send');
});

test('a request whose email was not sent can be tried again', () => {
	const limit = send_limit(() => 0);

	limit.ask('use:ana');
	limit.forget('use:ana');
	expect(limit.ask('use:ana')).toBe('send');
});

test('100 requests an hour, then no more until it passes', () => {
	let now = 0;
	const limit = send_limit(() => now);

	for (let n = 0; n < 100; n++) limit.ask(String(n));
	expect(limit.ask('ana')).toBe('full');
	now += 60 * 60_000;
	expect(limit.ask('ana')).toBe('send');
});

test('a repeat counts towards the hour too', () => {
	let now = 0;
	const limit = send_limit(() => now);
	let sent = 0;

	for (let round = 0; round < 6; round++) {
		for (let n = 0; n < 60; n++)
			if (limit.ask(String(n)) === 'send') sent++;
		now += 10 * 60_000;
	}

	expect(sent).toBe(100);
});
