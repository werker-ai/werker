import { expect, test } from 'vitest';
import { reconnect_delay } from './listen-backoff.ts';

test('reconnecting waits one second, doubling to at most thirty', () => {
	expect([0, 1, 2, 3, 4, 5, 6, 20].map(reconnect_delay)).toEqual([
		1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
	]);
	expect(reconnect_delay(-1)).toBe(1_000);
});
