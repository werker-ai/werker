import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { while_permitted } from '#lib/server/live.js';
import {
	follow_factory_threads,
	follow_team_setup,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/** One browser connection, with both Postgres feeds scoped to its lifetime. */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { tenant_id } = membership;
	const { id } = event.params;
	const stop = new AbortController();
	const signal = AbortSignal.any([event.request.signal, stop.signal]);
	const encode = new TextEncoder();

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			async function forward<T>(
				name: string,
				feed: AsyncIterable<T>,
			) {
				for await (const value of while_permitted(
					event,
					membership,
					'view:agent',
					feed,
				)) {
					if (signal.aborted) return;
					controller.enqueue(
						encode.encode(
							`event: ${name}\ndata: ${JSON.stringify(value)}\n\n`,
						),
					);
				}
			}

			// End both listeners if either ends (including access revocation).
			void Promise.race([
				forward(
					'team',
					follow_team_setup(db, tenant_id, id, { signal }),
				),
				forward(
					'threads',
					follow_factory_threads(db, tenant_id, id, { signal }),
				),
			])
				.then(
					() => {
						if (!stop.signal.aborted) controller.close();
					},
					(error: Error) => {
						if (!stop.signal.aborted) controller.error(error);
					},
				)
				.finally(() => stop.abort());
		},
		cancel() {
			stop.abort();
		},
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store',
		},
	});
};

export { get_activity as GET };
