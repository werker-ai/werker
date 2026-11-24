/**
 * Rejects when `signal` aborts; the work itself goes on (a provider
 * with no way to cancel a command keeps running it in the sandbox until
 * the sandbox is deleted).
 */
export function until_aborted<Value>(
	work: Promise<Value>,
	signal: AbortSignal | undefined,
) {
	if (!signal) return work;
	signal.throwIfAborted();

	return new Promise<Value>((resolve, reject) => {
		const stop = () => reject(signal.reason);

		signal.addEventListener('abort', stop, { once: true });
		work
			.then(resolve, reject)
			.finally(() => signal.removeEventListener('abort', stop));
	});
}
