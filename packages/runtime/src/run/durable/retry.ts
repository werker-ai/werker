import type { Context } from '@earendil-works/chord/context';
import { is_transient_db_error } from '@werkerai/db';

/** How many times a durable read or write is tried before its error stands. */
export const durable_tries = 8;

/**
 * How long to wait before try `failures + 1`: doubling from 100 ms, at
 * most 5 s. Eight tries wait about 11 s in all, inside a run's 30 s lease.
 */
export function durable_retry_delay(failures: number) {
	return Math.min(100 * 2 ** Math.max(0, failures - 1), 5_000);
}

const wait = (ms: number, signal: AbortSignal | undefined) =>
	new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(signal.reason);

		const timer = setTimeout(() => {
			signal?.removeEventListener('abort', aborted);
			resolve();
		}, ms);

		const aborted = () => {
			clearTimeout(timer);
			reject(signal!.reason);
		};

		signal?.addEventListener('abort', aborted, { once: true });
	});

/**
 * Runs `call`, trying it again after a database failure that passes
 * (`is_transient_db_error`). Pi ends a run on any storage error, so the
 * storage retries itself. Stops waiting when `context` is cancelled.
 */
export async function with_retries<T>(
	context: Context | undefined,
	call: () => Promise<T>,
): Promise<T> {
	for (let failures = 0; ; failures++) {
		try {
			return await call();
		} catch (error) {
			if (
				failures + 1 >= durable_tries ||
				!(error instanceof Error) ||
				!is_transient_db_error(error)
			)
				throw error;

			await wait(
				durable_retry_delay(failures + 1),
				context?.abortSignal,
			);
		}
	}
}
