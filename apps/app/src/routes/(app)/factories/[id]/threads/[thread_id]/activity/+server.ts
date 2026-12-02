import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/live/event-stream.js';
import {
	follow_factory_status,
	follow_factory_thread,
	status_since,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * One room, live: its messages and turns as they are committed, and
 * what its factory's team is doing for the side panel.
 */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { id, thread_id } = event.params;
	const since = status_since(event.url.searchParams.get('since'));

	return event_stream(event, membership, 'view:agent', {
		thread: (signal) =>
			follow_factory_thread(
				db,
				membership.workspace_id,
				id,
				thread_id,
				{
					signal,
				},
			),
		status: (signal) =>
			follow_factory_status(db, membership.workspace_id, id, {
				since,
				signal,
			}),
	});
};

export { get_activity as GET };
