import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/event-stream.js';
import {
	follow_factory_threads,
	follow_team_setup,
} from '@werkerai/core';
import type { RequestHandler } from './$types';

/** A factory's team setup and its rooms, live, on one connection. */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { tenant_id } = membership;
	const { id } = event.params;

	return event_stream(event, membership, 'view:agent', {
		team: (signal) =>
			follow_team_setup(db, tenant_id, id, { signal }),
		threads: (signal) =>
			follow_factory_threads(db, tenant_id, id, { signal }),
	});
};

export { get_activity as GET };
