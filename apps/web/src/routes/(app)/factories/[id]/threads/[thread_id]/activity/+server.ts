import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/event-stream.js';
import { follow_factory_thread } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** One room, live: its messages and turns as they are committed. */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { id, thread_id } = event.params;

	return event_stream(event, membership, 'view:agent', {
		thread: (signal) =>
			follow_factory_thread(db, membership.tenant_id, id, thread_id, {
				signal,
			}),
	});
};

export { get_activity as GET };
