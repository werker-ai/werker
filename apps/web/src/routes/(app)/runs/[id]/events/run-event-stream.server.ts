import {
	is_finished,
	type read_run_events,
	type watch_run,
} from '@werkerai/core';

export const fallback_poll_ms = 30_000;
export const heartbeat_ms = 15_000;

/** A run's events after some ID, and the run as it is now. */
export type RunBatch = Awaited<ReturnType<typeof read_run_events>>;

/** Where a stream reads one run from, and how it hears of changes. */
export type RunFeed = {
	/** The run's events after an event ID, under the workspace's access. */
	read: (after: number) => Promise<RunBatch>;
	/** Calls `wake` when the run has new events. */
	watch: (wake: () => void) => ReturnType<typeof watch_run>;
	/** Calls `wake` when the run's trace was written again. */
	watch_trace: (wake: () => void) => ReturnType<typeof watch_run>;
};

/** One connection's place in a run's events, and what it has open. */
class RunFollower {
	#closed = false;
	#busy = false;
	#again = false;
	#last_status = '';
	#after: number;
	#encoder = new TextEncoder();
	#controller: ReadableStreamDefaultController<Uint8Array>;
	#feed: RunFeed;

	/**
	 * Closes the stream and lets go of its subscriptions and timers.
	 * Nothing to undo until `start` has subscribed.
	 */
	cleanup = () => {};

	constructor(
		controller: ReadableStreamDefaultController<Uint8Array>,
		feed: RunFeed,
		after: number,
	) {
		this.#controller = controller;
		this.#feed = feed;
		this.#after = after;
	}

	// The client can cancel the stream at any moment; writing to or
	// closing a cancelled stream throws, so both are guarded.
	#write(text: string) {
		if (this.#closed) return;

		try {
			this.#controller.enqueue(this.#encoder.encode(text));
		} catch {
			this.cleanup();
		}
	}

	#send(
		event: 'run-event' | 'run-status',
		data: RunBatch['events'][number] | RunBatch['run'],
	) {
		this.#write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
	}

	#deliver(batch: RunBatch) {
		for (const event of batch.events) {
			this.#send('run-event', event);
			this.#after = event.id;
		}

		const status = JSON.stringify(batch.run ?? null);

		if (batch.run && status !== this.#last_status) {
			this.#last_status = status;
			this.#send('run-status', batch.run);
		}

		if (
			batch.run &&
			batch.run.status !== 'needs_input' &&
			is_finished(batch.run.status)
		)
			this.cleanup();
	}

	/** Reads what is new; a wake during a read causes one more read. */
	async #pump() {
		if (this.#closed) return;

		if (this.#busy) {
			this.#again = true;

			return;
		}

		this.#busy = true;

		try {
			do {
				this.#again = false;
				this.#deliver(await this.#feed.read(this.#after));
			} while (this.#again && !this.#closed);
		} catch {
			this.cleanup();
		} finally {
			this.#busy = false;
		}
	}

	/** Subscribes, sends the first read, then follows until closed. */
	async start(first: RunBatch, signal: AbortSignal) {
		const unsubscribe = await this.#feed.watch(
			() => void this.#pump(),
		);

		const unsubscribe_trace = await this.#feed.watch_trace(() =>
			this.#write('event: run-trace\ndata: {}\n\n'),
		);

		const poll = setInterval(
			() => void this.#pump(),
			fallback_poll_ms,
		);

		const heartbeat = setInterval(
			() => this.#write(': keep-alive\n\n'),
			heartbeat_ms,
		);

		this.cleanup = () => {
			if (this.#closed) return;
			this.#closed = true;
			unsubscribe();
			unsubscribe_trace();
			clearInterval(poll);
			clearInterval(heartbeat);

			try {
				this.#controller.close();
			} catch {
				// Already cancelled by the client.
			}
		};

		signal.addEventListener('abort', () => this.cleanup());

		this.#deliver(first);
		// Anything published between the first read and subscribing.
		void this.#pump();
	}
}

/**
 * The body of the server-sent events response for one run: `first`,
 * then what `feed` reads after it whenever the run changes, until the
 * run ends, the client goes (`signal`), or a read fails.
 */
export function run_event_stream(
	feed: RunFeed,
	first: RunBatch,
	after: number,
	signal: AbortSignal,
): ReadableStream<Uint8Array> {
	let follower: RunFollower | undefined;

	return new ReadableStream<Uint8Array>({
		async start(controller) {
			follower = new RunFollower(controller, feed, after);
			await follower.start(first, signal);
		},
		cancel() {
			follower?.cleanup();
		},
	});
}
