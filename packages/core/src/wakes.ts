/**
 * Turns a subscription into an async iterator for live reads: yields
 * once straight away, then once after each burst of wakes. The reader
 * queries the database on every yield, so a missed notification only
 * delays an update until the fallback wake.
 *
 * Ends when `signal` aborts. Unsubscribes when the consumer stops
 * iterating, however it stops.
 */
export async function* wakes(
	subscribe: (wake: () => void) => Promise<() => void>,
	options: {
		signal?: AbortSignal;
		/** Wake anyway this often, in case a notification was lost. */
		fallback_ms?: number;
		/** Wait this long after a wake so a burst causes one read. */
		settle_ms?: number;
	} = {},
): AsyncGenerator<void, void, void> {
	const { signal, fallback_ms = 30_000, settle_ms = 75 } = options;
	let woken = false;
	let release: (() => void) | undefined;

	const wake = () => {
		woken = true;
		release?.();
	};

	// Subscribe before the first yield: nothing published between the
	// first read and listening is missed.
	const unsubscribe = await subscribe(wake);
	const fallback = setInterval(wake, fallback_ms);
	signal?.addEventListener('abort', wake, { once: true });

	try {
		while (!signal?.aborted) {
			woken = false;
			yield;

			if (!woken) {
				await new Promise<void>((resolve) => {
					release = resolve;
				});
				release = undefined;
			}

			if (signal?.aborted) return;

			if (settle_ms > 0)
				await new Promise((resolve) =>
					setTimeout(resolve, settle_ms),
				);
		}
	} finally {
		unsubscribe();
		clearInterval(fallback);
		signal?.removeEventListener('abort', wake);
	}
}
