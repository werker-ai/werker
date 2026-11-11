/**
 * One running source shared by every consumer that asks for the same
 * key: the first consumer starts it, later ones join it, and it stops
 * when the last one leaves. A consumer gets the latest value straight
 * away when there is one, then each new value; a slow consumer skips
 * to the latest. If the source fails, every consumer fails with it and
 * the next one to arrive starts a fresh source.
 *
 * For live reads many open pages share: a change then costs one
 * database read however many pages are watching.
 */
export class SharedFeed<T> {
	#sources = new Map<string, Source<T>>();

	/** How many keys have a running source; for tests. */
	get size() {
		return this.#sources.size;
	}

	async *follow(
		key: string,
		start: (signal: AbortSignal) => AsyncIterable<T>,
		signal?: AbortSignal,
	): AsyncGenerator<T, void, void> {
		let latest: { value: T } | undefined;
		let failure: { error: unknown } | undefined;
		let ended = false;
		let release: (() => void) | undefined;
		const wake = () => release?.();

		const leave = this.#join(key, start, {
			value(value) {
				latest = { value };
				wake();
			},
			fail(error) {
				failure = { error };
				wake();
			},
			end() {
				ended = true;
				wake();
			},
		});

		signal?.addEventListener('abort', wake, { once: true });

		try {
			while (!signal?.aborted) {
				if (latest) {
					const { value } = latest;
					latest = undefined;
					yield value;
					continue;
				}

				if (failure) throw failure.error;

				if (ended) return;
				await new Promise<void>((resolve) => {
					release = resolve;
				});
				release = undefined;
			}
		} finally {
			leave();
			signal?.removeEventListener('abort', wake);
		}
	}

	#join(
		key: string,
		start: (signal: AbortSignal) => AsyncIterable<T>,
		consumer: Consumer<T>,
	) {
		let source = this.#sources.get(key);

		if (!source) {
			const created: Source<T> = {
				consumers: new Set(),
				stop: new AbortController(),
			};

			source = created;
			this.#sources.set(key, created);

			const settle = (tell: (consumer: Consumer<T>) => void) => {
				// Only if this is still the key's source: a stopped one
				// must not remove its replacement.
				if (this.#sources.get(key) === created)
					this.#sources.delete(key);

				for (const joined of created.consumers) tell(joined);
			};

			void (async () => {
				for await (const value of start(created.stop.signal)) {
					created.latest = { value };

					for (const joined of created.consumers) joined.value(value);
				}
			})().then(
				() => settle((joined) => joined.end()),
				(error: unknown) => settle((joined) => joined.fail(error)),
			);
		}

		const joined = source;
		joined.consumers.add(consumer);

		if (joined.latest) consumer.value(joined.latest.value);

		return () => {
			joined.consumers.delete(consumer);

			if (joined.consumers.size > 0) return;

			if (this.#sources.get(key) === joined)
				this.#sources.delete(key);
			joined.stop.abort();
		};
	}
}

type Consumer<T> = {
	value(value: T): void;
	fail(error: unknown): void;
	end(): void;
};

type Source<T> = {
	consumers: Set<Consumer<T>>;
	stop: AbortController;
	latest?: { value: T };
};
