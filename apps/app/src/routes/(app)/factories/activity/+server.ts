import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/live/event-stream.js';
import { follow_factories } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** The workspace's factories, live: the factory index follows it. */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	return event_stream(event, membership, 'view:agent', {
		factories: (signal) =>
			follow_factories(db, membership.workspace_id, { signal }),
	});
};

export { get_activity as GET };
