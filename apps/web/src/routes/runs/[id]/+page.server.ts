import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { error } from '@sveltejs/kit';
import { get_run } from '@werkerai/core';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const membership = require_permission(event, 'view:run');
	const run = await get_run(
		db,
		membership.tenant_id,
		event.params.id,
	);
	if (!run) error(404, 'Not found');
	return { run };
};
