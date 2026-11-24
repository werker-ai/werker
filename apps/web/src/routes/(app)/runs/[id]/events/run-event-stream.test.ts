import type { RunEvent, RunOutcome } from '@werkerai/domain';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	fallback_poll_ms,
	heartbeat_ms,
	run_event_stream,
	type RunBatch,
	type RunFeed,
} from './run-event-stream.server.ts';

const event = (id: number): RunEvent => ({
	id,
	at: '2026-11-24T10:00:00Z',
	kind: 'status',
	text: `Event ${id}`,
	data: null,
});

const outcome = (
	status: RunOutcome['status'],
	change: Partial<RunOutcome> = {},
): RunOutcome => ({
	status,
	result: null,
	error: null,
	needs: null,
	started_at: '2026-11-24T10:00:00Z',
	finished_at: null,
	...change,
});

const running = outcome('running');

const event_text = (item: RunEvent) =>
	`event: run-event\ndata: ${JSON.stringify(item)}\n\n`;

const status_text = (run: RunOutcome) =>
	`event: run-status\ndata: ${JSON.stringify(run)}\n\n`;

/** The callbacks a stream gave the feed, once it subscribed. */
type Wakes = { run?: () => void; trace?: () => void };

/** A read left unanswered until the test answers it. */
type Pending = { give?: (batch: RunBatch) => void };

/** A feed whose reads are answered from `batches`, in order. */
function fake_feed(batches: RunBatch[] = []) {
	const wakes: Wakes = {};
	const unsubscribe = vi.fn();
	const unsubscribe_trace = vi.fn();

	const read = vi.fn<RunFeed['read']>(async () => {
		const next = batches.shift();

		if (!next) return { events: [], run: running };

		return next;
	});

	const feed: RunFeed = {
		read,
		watch: async (wake) => {
			wakes.run = wake;

			return unsubscribe;
		},
		watch_trace: async (wake) => {
			wakes.trace = wake;

			return unsubscribe_trace;
		},
	};

	return { feed, read, wakes, unsubscribe, unsubscribe_trace };
}

/** Everything the stream has written so far, and whether it closed. */
function reading(stream: ReadableStream<Uint8Array>) {
	const seen = { text: '', closed: false };
	const reader = stream.getReader();
	const decoder = new TextDecoder();

	void (async () => {
		for (;;) {
			const next = await reader.read();

			if (next.done) break;
			seen.text += decoder.decode(next.value);
		}

		seen.closed = true;
	})();

	return { seen, cancel: () => reader.cancel() };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

test('sends the first events and status, then reads on from the last event sent', async () => {
	const { feed, read } = fake_feed();

	const { seen } = reading(
		run_event_stream(
			feed,
			{ events: [event(4), event(5)], run: running },
			3,
			new AbortController().signal,
		),
	);

	await settle();

	expect(seen.text).toBe(
		event_text(event(4)) +
			event_text(event(5)) +
			status_text(running),
	);
	expect(read).toHaveBeenCalledExactlyOnceWith(5);
	expect(seen.closed).toBe(false);
});

test('a wake reads again, and an unchanged status is not sent twice', async () => {
	const waiting = outcome('needs_input', { needs: 'Which one?' });

	const { feed, read, wakes } = fake_feed([
		{ events: [], run: running },
		{ events: [event(1)], run: running },
		{ events: [], run: waiting },
	]);

	const { seen } = reading(
		run_event_stream(
			feed,
			{ events: [], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();
	wakes.run?.();
	await settle();
	wakes.run?.();
	await settle();

	// Waiting for an answer is a status like any other: sent, and the
	// stream stays open for what follows the answer.
	expect(seen.text).toBe(
		status_text(running) +
			event_text(event(1)) +
			status_text(waiting),
	);
	expect(read.mock.calls).toEqual([[0], [0], [1]]);
	expect(seen.closed).toBe(false);
});

test('wakes during a read cause one more read, not one each', async () => {
	const answer: Pending = {};
	const { feed, read, wakes } = fake_feed();

	read.mockImplementationOnce(
		() =>
			new Promise<RunBatch>((resolve) => {
				answer.give = resolve;
			}),
	);

	reading(
		run_event_stream(
			feed,
			{ events: [], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();
	wakes.run?.();
	wakes.run?.();
	wakes.run?.();
	expect(read).toHaveBeenCalledTimes(1);

	answer.give?.({ events: [event(7)], run: running });
	await settle();

	expect(read.mock.calls).toEqual([[0], [7]]);
});

test('a run that ended is sent, then the stream closes and lets go of everything', async () => {
	const done = outcome('done', { result: 'All good' });

	const { feed, read, wakes, unsubscribe, unsubscribe_trace } =
		fake_feed([{ events: [event(2)], run: done }]);

	const { seen } = reading(
		run_event_stream(
			feed,
			{ events: [event(1)], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();

	expect(seen.text).toBe(
		event_text(event(1)) +
			status_text(running) +
			event_text(event(2)) +
			status_text(done),
	);
	expect(seen.closed).toBe(true);
	expect(unsubscribe).toHaveBeenCalledOnce();
	expect(unsubscribe_trace).toHaveBeenCalledOnce();

	// Nothing is read or written once closed.
	wakes.run?.();
	wakes.trace?.();
	await vi.advanceTimersByTimeAsync(fallback_poll_ms * 2);
	expect(read).toHaveBeenCalledTimes(1);
	expect(seen.text.endsWith(status_text(done))).toBe(true);
});

test('says when the trace was written, keeps the connection alive and polls as a fallback', async () => {
	const { feed, read, wakes } = fake_feed();

	const { seen } = reading(
		run_event_stream(
			feed,
			{ events: [], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();
	wakes.trace?.();
	await vi.advanceTimersByTimeAsync(heartbeat_ms);

	expect(seen.text).toBe(
		`${status_text(running)}event: run-trace\ndata: {}\n\n: keep-alive\n\n`,
	);
	expect(read).toHaveBeenCalledTimes(1);

	await vi.advanceTimersByTimeAsync(fallback_poll_ms - heartbeat_ms);
	expect(read).toHaveBeenCalledTimes(2);
});

test('the client leaving closes the stream, by abort or by cancel', async () => {
	const aborted = fake_feed();
	const abort = new AbortController();

	const first = reading(
		run_event_stream(
			aborted.feed,
			{ events: [], run: running },
			0,
			abort.signal,
		),
	);

	await settle();
	abort.abort();
	await settle();

	expect(first.seen.closed).toBe(true);
	expect(aborted.unsubscribe).toHaveBeenCalledOnce();
	expect(aborted.unsubscribe_trace).toHaveBeenCalledOnce();

	const cancelled = fake_feed();

	const second = reading(
		run_event_stream(
			cancelled.feed,
			{ events: [], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();
	await second.cancel();
	await vi.advanceTimersByTimeAsync(fallback_poll_ms);

	expect(cancelled.unsubscribe).toHaveBeenCalledOnce();
	expect(cancelled.unsubscribe_trace).toHaveBeenCalledOnce();
	expect(cancelled.read).toHaveBeenCalledTimes(1);
});

test('a read that fails closes the stream', async () => {
	const { feed, read, unsubscribe } = fake_feed();

	read.mockRejectedValueOnce(new Error('database gone'));

	const { seen } = reading(
		run_event_stream(
			feed,
			{ events: [], run: running },
			0,
			new AbortController().signal,
		),
	);

	await settle();

	expect(seen.text).toBe(status_text(running));
	expect(seen.closed).toBe(true);
	expect(unsubscribe).toHaveBeenCalledOnce();
});
