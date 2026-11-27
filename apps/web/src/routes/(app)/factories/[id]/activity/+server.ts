import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/event-stream.js';
import {
	follow_factory_status,
	follow_factory_threads,
	follow_team_setup,
	status_since,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * A factory's team setup, its rooms and what its team is doing, live,
 * on one connection. `since` is the page's own midnight, for the cost
 * of today.
 */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { tenant_id } = membership;
	const { id } = event.params;
	const since = status_since(event.url.searchParams.get('since'));

	return event_stream(event, membership, 'view:agent', {
		team: (signal) =>
			follow_team_setup(db, tenant_id, id, { signal }),
		threads: (signal) =>
			follow_factory_threads(db, tenant_id, id, { signal }),
		status: (signal) =>
			follow_factory_status(db, tenant_id, id, { since, signal }),
	});
};

export { get_activity as GET };
