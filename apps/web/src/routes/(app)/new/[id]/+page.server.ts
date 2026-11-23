import { require_permission } from '#lib/server/access.js';
import { db } from '#lib/server/db.js';
import { error, redirect } from '@sveltejs/kit';
import { get_run } from '@werkerai/core';
import type { PageServerLoad } from './$types';

/**
 * This page follows a request while it becomes saved work. Once the
 * work is saved the run has its own page.
 */
export const load: PageServerLoad = async (event) => {
	const membership = require_permission(event, 'view:run');

	if (!/^[0-9a-f-]{36}$/i.test(event.params.id))
		error(404, 'Not found');

	const run = await get_run(
		db,
		membership.tenant_id,
		event.params.id,
	);

	if (!run) error(404, 'Not found');

	if (!run.is_generating) redirect(307, `/runs/${run.id}`);
};
