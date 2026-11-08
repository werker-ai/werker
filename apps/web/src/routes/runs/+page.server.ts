import { dev_tenant } from '#lib/server/db.js';
import { list_runs } from '#lib/server/runs.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	const tenant_id = await dev_tenant(url);
	return {
		tenant: url.searchParams.get('tenant') ?? 'tenant-a',
		runs: await list_runs(tenant_id),
	};
};
