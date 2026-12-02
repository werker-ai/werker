import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { permitted_chunks } from '#lib/server/live/live.js';
import { error } from '@sveltejs/kit';
import {
	read_run_events,
	watch_run,
	watch_run_trace,
} from '@werkerai/core';
import type { RequestHandler } from './$types';
import { run_event_stream } from './run-event-stream.server.js';

/**
 * Server-sent events for one run: stored events after `?after=`, then
 * new ones as they are published. Notifications only wake the stream;
 * every send comes from a query under the workspace's row-level security.
 * `run-trace` carries nothing: it says the run's trace was written
 * again, and the page reads it through its own query.
 */
export const GET: RequestHandler = async (event) => {
	const { params, url, request } = event;

	const membership = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	const permitted = permitted_chunks(event, membership, 'view:run');
	const { workspace_id } = membership;
	const after = Number(url.searchParams.get('after') ?? 0);

	const first = await read_run_events(
		db,
		workspace_id,
		params.id,
		after,
	);

	if (!first.run) error(404, 'Not found');

	const stream = run_event_stream(
		{
			read: (from) =>
				read_run_events(db, workspace_id, params.id, from),
			watch: (wake) => watch_run(db, params.id, wake),
			watch_trace: (wake) => watch_run_trace(db, params.id, wake),
		},
		first,
		after,
		request.signal,
	);

	return new Response(stream.pipeThrough(permitted), {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-cache',
		},
	});
};
