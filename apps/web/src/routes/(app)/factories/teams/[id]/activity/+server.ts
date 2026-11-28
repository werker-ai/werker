import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { event_stream } from '#lib/server/event-stream.js';
import { follow_change, list_tenant_models } from '@werkerai/core';
import type { RequestHandler } from './$types';

/** A starter's latest change by asking and what its run says, live. */
const get_activity: RequestHandler = (event) => {
	const membership = require_permission(event, 'view:agent', {
		redirect_to_sign_in: false,
	});

	const { tenant_id } = membership;
	const { id } = event.params;

	return event_stream(event, membership, 'view:agent', {
		change: (signal) =>
			follow_change(
				db,
				tenant_id,
				{ kind: 'starter', id },
				() => list_tenant_models(db, tenant_id),
				{ signal },
			),
	});
};

export { get_activity as GET };
