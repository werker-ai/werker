import { error } from '@sveltejs/kit';
import { db, dev_tenant } from '#lib/server/db.js';
import { get_run } from '@werkerai/core';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const tenant_id = await dev_tenant(url);
	const run = await get_run(db, tenant_id, params.id);
	if (!run) error(404, 'Not found');
	return {
		tenant: url.searchParams.get('tenant') ?? 'tenant-a',
		run,
	};
};
