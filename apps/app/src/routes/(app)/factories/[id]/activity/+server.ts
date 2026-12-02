import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/live/event-stream.js';
import {
	follow_change,
	follow_factory_status,
	follow_factory_threads,
	status_since,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * A factory's latest change by asking (a new factory's fit to its
 * brief among them), its rooms and what its team is doing, live,
 * on one connection. `since` is the page's own midnight, for the cost
 * of today.
 */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { workspace_id } = membership;
	const { id } = event.params;
	const since = status_since(event.url.searchParams.get('since'));

	return event_stream(event, membership, 'view:agent', {
		change: (signal) =>
			follow_change(
				db,
				workspace_id,
				{ kind: 'factory', id },
				{ signal },
			),
		threads: (signal) =>
			follow_factory_threads(db, workspace_id, id, { signal }),
		status: (signal) =>
			follow_factory_status(db, workspace_id, id, { since, signal }),
	});
};

export { get_activity as GET };
