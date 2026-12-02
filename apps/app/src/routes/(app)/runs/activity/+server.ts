import { require_permission } from '#lib/server/auth/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/live/event-stream.js';
import { follow_decisions, follow_runs } from '@werkerai/core';
import type { RequestHandler } from './$types';

/**
 * The workspace's latest runs and the runs waiting for the person,
 * live, on one connection per browser tab: the sidebar, the header, the
 * run notices and the runs, dashboard and decisions pages all read it
 * (`#lib/run/workspace-activity.js`).
 */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:run', {
		redirect_to_sign_in: false,
	});

	return event_stream(event, membership, 'view:run', {
		runs: (signal) =>
			follow_runs(db, membership.workspace_id, { signal }),
		decisions: (signal) =>
			follow_decisions(db, membership.workspace_id, { signal }),
	});
};

export { get_activity as GET };
