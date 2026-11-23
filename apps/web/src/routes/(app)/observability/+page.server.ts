import { require_permission } from '#lib/server/access.js';
import type { PageServerLoad } from './$types';

/** The tenant's run traces and costs: for those who may see runs. */
export const load: PageServerLoad = (event) => {
	require_permission(event, 'view:run');
};
