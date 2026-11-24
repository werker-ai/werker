import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { error } from '@sveltejs/kit';
import {
	is_finished,
	read_run_events,
	watch_run,
	watch_run_trace,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

const fallback_poll_ms = 30_000;
const heartbeat_ms = 15_000;

/**
 * Server-sent events for one run: stored events after `?after=`, then
 * new ones as they are published. Notifications only wake the stream;
 * every send comes from a query under the tenant's row-level security.
 * `run-trace` carries nothing: it says the run's trace was written
 * again, and the page reads it through its own query.
 */
export const GET: RequestHandler = async (event) => {
	const { params, url, request } = event;

	const { tenant_id } = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	let after = Number(url.searchParams.get('after') ?? 0);

	const first = await read_run_events(
		db,
		tenant_id,
		params.id,
		after,
	);

	if (!first.run) error(404, 'Not found');

	const encoder = new TextEncoder();
	let cleanup = () => {};

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			let closed = false;
			let busy = false;
			let again = false;
			let last_status = '';

			// The client can cancel the stream at any moment; writing to or
			// closing a cancelled stream throws, so both are guarded.
			const write = (text: string) => {
				if (closed) return;

				try {
					controller.enqueue(encoder.encode(text));
				} catch {
					cleanup();
				}
			};

			const send = (
				event: 'run-event' | 'run-status',
				data:
					| (typeof first)['events'][number]
					| (typeof first)['run'],
			) =>
				write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

			const deliver = (batch: typeof first) => {
				for (const event of batch.events) {
					send('run-event', event);
					after = event.id;
				}

				const status = JSON.stringify(batch.run ?? null);

				if (batch.run && status !== last_status) {
					last_status = status;
					send('run-status', batch.run);
				}

				if (
					batch.run &&
					batch.run.status !== 'needs_input' &&
					is_finished(batch.run.status)
				)
					cleanup();
			};

			const pump = async () => {
				if (closed) return;

				if (busy) {
					again = true;

					return;
				}

				busy = true;

				try {
					do {
						again = false;
						deliver(
							await read_run_events(db, tenant_id, params.id, after),
						);
					} while (again && !closed);
				} catch {
					cleanup();
				} finally {
					busy = false;
				}
			};

			const unsubscribe = await watch_run(
				db,
				params.id,
				() => void pump(),
			);

			const unsubscribe_trace = await watch_run_trace(
				db,
				params.id,
				() => write('event: run-trace\ndata: {}\n\n'),
			);

			const poll = setInterval(() => void pump(), fallback_poll_ms);

			const heartbeat = setInterval(
				() => write(': keep-alive\n\n'),
				heartbeat_ms,
			);

			cleanup = () => {
				if (closed) return;
				closed = true;
				unsubscribe();
				unsubscribe_trace();
				clearInterval(poll);
				clearInterval(heartbeat);

				try {
					controller.close();
				} catch {
					// Already cancelled by the client.
				}
			};

			request.signal.addEventListener('abort', () => cleanup());

			deliver(first);
			// Anything published between the first read and subscribing.
			void pump();
		},
		cancel() {
			cleanup();
		},
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
		},
	});
};
