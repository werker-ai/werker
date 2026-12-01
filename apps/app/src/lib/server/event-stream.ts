import type { RequestEvent } from '@sveltejs/kit';
import type { Membership, Permission } from '@werkerai/domain';
import { while_permitted } from './live.ts';

/**
 * A page's live feeds on one browser connection, as server-sent
 * events named after each feed. A page opens it with `live_events`
 * and closes it when it is left; a `query.live` stream is closed only
 * when the browser garbage-collects it, and enough left open use up
 * the six connections a browser allows one host.
 *
 * Each feed is given a signal that aborts when the browser goes or
 * any feed ends, which includes the session losing `permission`.
 */
export function event_stream(
	event: Pick<RequestEvent, 'request'>,
	membership: Membership,
	permission: Permission,
	feeds: Readonly<
		Record<string, (signal: AbortSignal) => AsyncIterable<unknown>>
	>,
) {
	const stop = new AbortController();
	const signal = AbortSignal.any([event.request.signal, stop.signal]);
	const encode = new TextEncoder();

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			async function forward(
				name: string,
				feed: AsyncIterable<unknown>,
			) {
				for await (const value of while_permitted(
					event,
					membership,
					permission,
					feed,
				)) {
					if (signal.aborted) return;
					controller.enqueue(
						encode.encode(
							`event: ${name}\ndata: ${JSON.stringify(value ?? null)}\n\n`,
						),
					);
				}
			}

			void Promise.race(
				Object.entries(feeds).map(([name, follow]) =>
					forward(name, follow(signal)),
				),
			)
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
}
