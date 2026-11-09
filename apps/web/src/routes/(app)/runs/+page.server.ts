import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { list_runs } from '@werkerai/core';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const membership = require_permission(event, 'view:run');
	return {
		tenant_name: membership.tenant_name,
		email: event.locals.user?.email ?? '',
		runs: await list_runs(db, membership.tenant_id),
	};
};
