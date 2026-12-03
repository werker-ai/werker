import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { expect, test, vi } from 'vitest';
import {
	durable_retry_delay,
	durable_tries,
	with_retries,
} from './retry.ts';

test('the wait doubles from 100 ms and stays at 5 s', () => {
	expect([1, 2, 3, 6, 7, 20].map(durable_retry_delay)).toEqual([
		100, 200, 400, 3_200, 5_000, 5_000,
	]);
});

test('a lost connection is tried again; a refusal is not', async () => {
	vi.useFakeTimers();

	try {
		const lost = Object.assign(new Error('Connection terminated'), {
			code: '08006',
		});

		const flaky = vi
			.fn()
			.mockRejectedValueOnce(lost)
			.mockResolvedValueOnce('stored');

		const result = with_retries(BACKGROUND_CONTEXT, flaky);
		await vi.runAllTimersAsync();
		expect(await result).toBe('stored');
		expect(flaky).toHaveBeenCalledTimes(2);

		const refused = vi
			.fn()
			.mockRejectedValue(new Error('ID 2 is taken'));

		await expect(
			with_retries(BACKGROUND_CONTEXT, refused),
		).rejects.toThrow('ID 2 is taken');
		expect(refused).toHaveBeenCalledTimes(1);

		const down = vi.fn().mockRejectedValue(lost);

		const gave_up = expect(
			with_retries(BACKGROUND_CONTEXT, down),
		).rejects.toBe(lost);

		await vi.runAllTimersAsync();
		await gave_up;
		expect(down).toHaveBeenCalledTimes(durable_tries);
	} finally {
		vi.useRealTimers();
	}
});
